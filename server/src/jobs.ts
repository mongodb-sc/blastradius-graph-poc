import { errorMessage, HttpError } from './errors.js';

export type JobName = 'seedDatabase' | 'seedCollections' | 'createIndexes' | 'eventEmbeddings';

export interface JobState {
  state: 'idle' | 'running' | 'done' | 'error';
  message: string;
  progress: number;
  startedAt?: string;
  finishedAt?: string;
  result?: unknown;
}

export type Reporter = (message: string, progress?: number) => void;

const jobs: Record<JobName, JobState> = {
  seedDatabase: { state: 'idle', message: '', progress: 0 },
  seedCollections: { state: 'idle', message: '', progress: 0 },
  createIndexes: { state: 'idle', message: '', progress: 0 },
  eventEmbeddings: { state: 'idle', message: '', progress: 0 },
};

export function getJobs(): Record<JobName, JobState> {
  return jobs;
}

export function startJob(name: JobName, fn: (report: Reporter) => Promise<unknown>): JobState {
  if (Object.values(jobs).some((j) => j.state === 'running')) {
    throw new HttpError(409, 'Another setup step is still running. Wait for it to finish.');
  }
  const job: JobState = { state: 'running', message: 'Starting…', progress: 0, startedAt: new Date().toISOString() };
  jobs[name] = job;
  const report: Reporter = (message, progress) => {
    job.message = message;
    if (progress !== undefined) job.progress = Math.max(0, Math.min(1, progress));
  };
  fn(report)
    .then((result) => {
      Object.assign(job, { state: 'done', progress: 1, message: 'Completed', result, finishedAt: new Date().toISOString() });
    })
    .catch((err: unknown) => {
      Object.assign(job, { state: 'error', message: errorMessage(err), finishedAt: new Date().toISOString() });
    });
  return job;
}
