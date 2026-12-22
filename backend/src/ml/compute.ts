import { planRoutes } from '../optim/vrp';
import { forecastDemand } from './forecast';
import { assessRisk } from './risk';

/** Everything heavy enough to leave the main thread. Pure functions of their input. */
export const JOBS = { forecast: forecastDemand, risk: assessRisk, routes: planRoutes };
export type JobName = keyof typeof JOBS;
