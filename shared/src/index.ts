// Everything the frontend and the backend share: Zod schemas, error codes, fixed lists.
// Importing this file also applies the global Zod setup (./zod).
export const APP_NAME = 'jotia';

export * from './zod';
export * from './errors';
export * from './lists';
export * from './rules';
export * from './search';
export * from './pagination';
export * from './common';
export * from './notifications';
export * from './socket';
export * from './users';
export * from './auth';
export * from './profile';
export * from './social';
export * from './listings';
export * from './chat';
export * from './api-keys';
export * from './two-factor';
export * from './admin';
export * from './oauth42';
export * from './reports';
export * from './status';
export * from './ratings';
