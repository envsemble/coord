// A project's statistics and its roadmap are two views of one page, Statistics: the switch between
// them ends the trail's row of both. All plans' statistics switch to a roadmap by asking for the
// project, since a roadmap is one project's.
import { Button, Row, SegmentedControl } from '@envsemble/envui';
import { EmptyState } from '../ui/EmptyState';
import { RoadmapIcon } from '../ui/icons';
import { ProjectAvatar } from '../projects/ProjectMenu';
import { roadmapPlace, statisticsPlace, type Place } from '../navigation/targets';
import type { Project } from '../types';

export type StatisticsView = 'statistics' | 'roadmap';

/** The switch between the statistics and the roadmap. */
export function ViewSwitch({ value, onChange }: { value: StatisticsView; onChange(view: StatisticsView): void }) {
  return <SegmentedControl aria-label="View" size="sm" value={value} onValueChange={view => onChange(view as StatisticsView)}
    items={[{ value: 'statistics', label: 'Statistics' }, { value: 'roadmap', label: 'Roadmap' }]} />;
}

/** The switch of a project's statistics or roadmap, going to the other. */
export function ProjectViewSwitch({ projectId, value, go }: { projectId: string; value: StatisticsView; go(place: Place): void }) {
  return <ViewSwitch value={value} onChange={view => go(view === 'roadmap' ? roadmapPlace(projectId) : statisticsPlace(projectId))} />;
}

/** The roadmap of all plans: which project's to show. */
export function RoadmapChooser({ projects, go }: { projects: Project[]; go(place: Place): void }) {
  return <EmptyState className="page-empty" icon={<RoadmapIcon />} title="Which project’s roadmap?" description="A roadmap shows one project’s work, in the order it happened."
    action={<Row gap={2} wrap>{projects.map(project => <Button key={project.id} variant="secondary" start={<ProjectAvatar project={project} />} onClick={() => go(roadmapPlace(project.id))}>{project.name}</Button>)}</Row>} />;
}
