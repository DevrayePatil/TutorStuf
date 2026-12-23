import { ButtonLink, Card, Icon } from '../components/ui'

export function NotFound() {
  return (
    <Card
      as="section"
      variant="tonal"
      padding="xl"
      className="mx-auto my-gutter-xl flex w-full max-w-lg flex-col items-center gap-gutter-md text-center"
    >
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-surface-variant text-primary">
        <Icon name="explore_off" className="text-[24px]" />
      </span>
      <h1 className="font-headline text-headline-md text-on-surface">Page not found</h1>
      <p className="font-body text-body-md text-on-surface-variant">
        The page you are looking for does not exist or has been moved.
      </p>
      <ButtonLink to="/" variant="primary">
        <Icon name="arrow_back" className="text-[18px]" />
        <span>Back to Subject Library</span>
      </ButtonLink>
    </Card>
  )
}
