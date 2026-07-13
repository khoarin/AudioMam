/**
 * Public entry for the AudioMam HTTP API client. Import from `@lib/api`; the surface is split into
 * cohesive domain modules (http, auth, system, catalog, catalogMetadata, search, editor, workspaces)
 * and re-exported here. All request shapes mirror docs/api/audiomam-api.openapi.yaml.
 */
export * from './http';
export * from './auth';
export * from './system';
export * from './catalog';
export * from './catalogMetadata';
export * from './search';
export * from './editor';
export * from './workspaces';
