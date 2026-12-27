from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status

from server.auth.dependencies import get_current_user
from server.auth.schemas import (
    AuthResponse,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    UpdateProfileRequest,
    UserPublic,
)
from server.config import Settings, get_settings
from server.db import (
    DuplicateEmailError,
    InvalidRefreshTokenError,
    UserRecord,
    create_user,
    get_user_by_email,
    revoke_refresh_token,
    rotate_refresh_token,
    store_refresh_token,
    update_user,
)
from server.security import (
    ACCESS_COOKIE_NAME,
    REFRESH_COOKIE_NAME,
    REFRESH_COOKIE_PATH,
    create_access_token,
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    verify_dummy_password,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _cookie_options(settings: Settings) -> tuple[bool, Literal["lax", "none"]]:
    is_prod = settings.is_production
    secure = True if is_prod else settings.cookie_secure
    samesite: Literal["lax", "none"] = "none" if is_prod else "lax"
    return secure, samesite


def _set_auth_cookies(
    response: Response,
    *,
    access_token: str,
    access_expires_in: int,
    refresh_token: str,
    settings: Settings,
) -> None:
    secure, samesite = _cookie_options(settings)
    response.set_cookie(
        key=ACCESS_COOKIE_NAME,
        value=access_token,
        httponly=True,
        secure=secure,
        samesite=samesite,
        max_age=access_expires_in,
        path="/",
    )
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=refresh_token,
        httponly=True,
        secure=secure,
        samesite=samesite,
        max_age=settings.refresh_token_expire_days * 24 * 60 * 60,
        path=REFRESH_COOKIE_PATH,
    )


def _clear_auth_cookies(response: Response, settings: Settings) -> None:
    secure, samesite = _cookie_options(settings)
    response.delete_cookie(
        key=ACCESS_COOKIE_NAME,
        path="/",
        httponly=True,
        secure=secure,
        samesite=samesite,
    )
    response.delete_cookie(
        key=REFRESH_COOKIE_NAME,
        path=REFRESH_COOKIE_PATH,
        httponly=True,
        secure=secure,
        samesite=samesite,
    )


def _issue_session(
    response: Response,
    user: UserRecord,
    settings: Settings,
) -> AuthResponse:
    access_token, expires_in = create_access_token(user.id, settings)
    raw_refresh = generate_refresh_token()
    store_refresh_token(
        settings.resolved_database_url,
        token_hash=hash_refresh_token(raw_refresh),
        user_id=user.id,
        expires_in_days=settings.refresh_token_expire_days,
    )
    _set_auth_cookies(
        response,
        access_token=access_token,
        access_expires_in=expires_in,
        refresh_token=raw_refresh,
        settings=settings,
    )
    return AuthResponse(
        user=UserPublic.model_validate(user),
        access_token=access_token,
        refresh_token=raw_refresh,
        expires_in=expires_in,
    )


@router.post(
    "/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED
)
def register(
    payload: RegisterRequest,
    response: Response,
    settings: Annotated[Settings, Depends(get_settings)],
) -> AuthResponse:
    try:
        user = create_user(
            settings.resolved_database_url,
            name=payload.name,
            email=payload.email,
            study_track=payload.study_track,
            password_hash=hash_password(payload.password),
        )
    except DuplicateEmailError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        ) from exc

    return _issue_session(response, user, settings)


@router.post("/login", response_model=AuthResponse)
def login(
    payload: LoginRequest,
    response: Response,
    settings: Annotated[Settings, Depends(get_settings)],
) -> AuthResponse:
    user = get_user_by_email(settings.resolved_database_url, payload.email)
    if user is None:
        verify_dummy_password(payload.password)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    if not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    return _issue_session(response, user, settings)


@router.post("/refresh", response_model=AuthResponse)
def refresh_session(
    request: Request,
    response: Response,
    settings: Annotated[Settings, Depends(get_settings)],
    payload: RefreshRequest | None = None,
) -> AuthResponse:
    raw_refresh = request.cookies.get(REFRESH_COOKIE_NAME) or (
        payload.refresh_token if payload else None
    )
    if not raw_refresh:
        _clear_auth_cookies(response, settings)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token missing",
        )

    new_refresh = generate_refresh_token()
    try:
        user = rotate_refresh_token(
            settings.resolved_database_url,
            old_token_hash=hash_refresh_token(raw_refresh),
            new_token_hash=hash_refresh_token(new_refresh),
            expires_in_days=settings.refresh_token_expire_days,
        )
    except InvalidRefreshTokenError as exc:
        _clear_auth_cookies(response, settings)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=str(exc),
        ) from exc

    access_token, expires_in = create_access_token(user.id, settings)
    _set_auth_cookies(
        response,
        access_token=access_token,
        access_expires_in=expires_in,
        refresh_token=new_refresh,
        settings=settings,
    )
    return AuthResponse(
        user=UserPublic.model_validate(user),
        access_token=access_token,
        refresh_token=new_refresh,
        expires_in=expires_in,
    )


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def logout(
    request: Request,
    response: Response,
    settings: Annotated[Settings, Depends(get_settings)],
    payload: RefreshRequest | None = None,
) -> None:
    raw_refresh = request.cookies.get(REFRESH_COOKIE_NAME) or (
        payload.refresh_token if payload else None
    )
    if raw_refresh:
        revoke_refresh_token(
            settings.resolved_database_url,
            hash_refresh_token(raw_refresh),
        )
    _clear_auth_cookies(response, settings)


@router.get("/me", response_model=UserPublic)
def get_me(
    current_user: Annotated[UserRecord, Depends(get_current_user)],
) -> UserPublic:
    return UserPublic.model_validate(current_user)


@router.patch("/me", response_model=UserPublic)
def update_me(
    payload: UpdateProfileRequest,
    current_user: Annotated[UserRecord, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> UserPublic:
    updated = update_user(
        settings.resolved_database_url,
        current_user.id,
        name=payload.name,
        study_track=payload.study_track,
    )
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User account not found",
        )
    return UserPublic.model_validate(updated)
