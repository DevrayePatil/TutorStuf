import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Badge, Button, Card, Icon, Input, Tabs } from '../components/ui'
import type { TabOption } from '../components/ui'
import { useLibrary } from '../context/useLibrary'
import { SUBJECTS } from '../data/learningData'
import type { Subject } from '../data/learningData'

type LibraryFilter = 'all' | 'in-library' | 'chemistry' | 'biology' | 'quantitative'

function getStatusPillText(subject: Subject, inLibrary: boolean) {
  if (!inLibrary) return 'Available'
  if (subject.status === 'completed' && subject.score !== undefined) {
    return `Completed · ${subject.score}%`
  }
  if (subject.status === 'learning' && subject.score !== undefined) {
    return `Learning · ${subject.score}%`
  }
  return 'Added · 0%'
}

export function SubjectLibraryPage() {
  const { isInLibrary, toggleSubject, libraryCount } = useLibrary()
  const [activeFilter, setActiveFilter] = useState<LibraryFilter>('all')
  const [searchQuery, setSearchQuery] = useState('')

  const filterOptions: TabOption<LibraryFilter>[] = useMemo(
    () => [
      { id: 'all', label: `All subjects (${SUBJECTS.length})` },
      { id: 'in-library', label: `In my library (${libraryCount})` },
      { id: 'chemistry', label: 'Chemistry' },
      { id: 'biology', label: 'Biology' },
      { id: 'quantitative', label: 'Physics & Stats' },
    ],
    [libraryCount],
  )

  const filteredSubjects = useMemo(() => {
    const query = searchQuery.trim().toLowerCase()
    return SUBJECTS.filter((subject) => {
      const inLib = isInLibrary(subject.id)
      const matchesFilter =
        activeFilter === 'all' ||
        (activeFilter === 'in-library' && inLib) ||
        subject.category === activeFilter
      const matchesSearch =
        !query ||
        subject.title.toLowerCase().includes(query) ||
        subject.summary.toLowerCase().includes(query) ||
        subject.categoryLabel.toLowerCase().includes(query)
      return matchesFilter && matchesSearch
    })
  }, [activeFilter, searchQuery, isInLibrary])

  return (
    <div className="flex flex-col gap-gutter-xl">
      <div className="flex flex-col justify-between gap-gutter-md border-b border-outline-variant pb-gutter-lg md:flex-row md:items-end">
        <div className="flex max-w-prose flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-lg text-on-surface">Subject Library</h1>
          <p className="text-pretty font-body text-body-lg text-on-surface-variant">
            Select subjects to add to your personal library and unlock chapters, AI tutor sessions, and scored assessments.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-gutter-sm">
          <Badge variant="success" icon="bookmark_added" iconSize="text-[16px]" className="py-gutter-sm">
            <span className="font-metric tabular-nums">
              {libraryCount} {libraryCount === 1 ? 'subject' : 'subjects'} in library
            </span>
          </Badge>
        </div>
      </div>

      <div className="flex flex-col justify-between gap-gutter-md lg:flex-row lg:items-center">
        <Tabs
          ariaLabel="Filter subjects by category"
          variant="pills"
          options={filterOptions}
          value={activeFilter}
          onChange={setActiveFilter}
        />

        <div className="relative w-full lg:w-80">
          <label htmlFor="subject-search" className="sr-only">
            Search subjects
          </label>
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-on-surface-variant">
            <Icon name="search" className="text-[18px]" />
          </span>
          <Input
            id="subject-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search subjects or topics..."
            className="pl-10"
          />
        </div>
      </div>

      {filteredSubjects.length === 0 ? (
        <Card variant="tonal" padding="xl" as="div" className="flex flex-col items-center gap-gutter-sm text-center">
          <Icon name="menu_book" className="text-[32px] text-on-surface-variant" />
          <h2 className="font-headline text-title-lg text-on-surface">No matching subjects</h2>
          <p className="font-body text-body-md text-on-surface-variant">
            Try clearing your search term or switching back to All subjects.
          </p>
          <Button
            variant="secondary"
            size="md"
            className="mt-gutter-xs"
            onClick={() => {
              setActiveFilter('all')
              setSearchQuery('')
            }}
          >
            Reset filters
          </Button>
        </Card>
      ) : (
        <section
          aria-label="Available subjects"
          className="grid grid-cols-1 items-stretch gap-gutter-lg md:grid-cols-2 lg:grid-cols-3"
        >
          {filteredSubjects.map((subject) => {
            const inLib = isInLibrary(subject.id)
            const statusText = getStatusPillText(subject, inLib)

            return (
              <Card
                key={subject.id}
                padding="lg"
                className="flex h-full flex-col justify-between gap-gutter-md"
              >
                <div className="flex flex-col gap-gutter-sm">
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <span className="font-body text-label-sm text-on-surface-variant">
                      {subject.categoryLabel}
                    </span>
                    <span
                      className={`inline-flex items-center rounded-full px-gutter-sm py-gutter-xs font-body text-label-sm tabular-nums ${
                        inLib
                          ? 'bg-surface-variant text-primary'
                          : 'border border-outline-variant bg-surface-container-low text-on-surface-variant'
                      }`}
                    >
                      {statusText}
                    </span>
                  </div>

                  <h2 className="font-headline text-title-lg text-on-surface">
                    {inLib ? (
                      <Link
                        to={`/subjects/${subject.id}`}
                        className="hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        {subject.title}
                      </Link>
                    ) : (
                      subject.title
                    )}
                  </h2>

                  <p className="text-pretty font-body text-body-md text-on-surface-variant">
                    {subject.summary}
                  </p>
                </div>

                <div className="flex flex-col gap-gutter-md border-t border-surface-container pt-gutter-sm">
                  <div className="flex items-center justify-between gap-gutter-sm">
                    <span className="font-metric text-label-sm tabular-nums text-on-surface-variant">
                      {subject.chapters} chapters
                    </span>
                    <span className="font-metric text-label-sm tabular-nums text-on-surface-variant">
                      {subject.assessments} unit tests
                    </span>
                  </div>

                  <div className="flex items-center gap-gutter-sm">
                    <Button
                      variant={inLib ? 'soft' : 'primary'}
                      fullWidth
                      aria-pressed={inLib}
                      onClick={() => toggleSubject(subject.id)}
                    >
                      <Icon name={inLib ? 'check_circle' : 'add'} className="text-[18px]" />
                      <span>{inLib ? 'In library' : 'Add to library'}</span>
                    </Button>
                    {inLib ? (
                      <Link
                        to={`/subjects/${subject.id}`}
                        aria-label={`Open ${subject.title} chapters`}
                        className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-outline-variant bg-surface-container-lowest text-on-surface transition-colors duration-[120ms] ease-out hover:bg-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      >
                        <Icon name="arrow_forward" className="text-[18px]" />
                      </Link>
                    ) : null}
                  </div>
                </div>
              </Card>
            )
          })}
        </section>
      )}
    </div>
  )
}
