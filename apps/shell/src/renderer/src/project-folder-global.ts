import type { ProjectFolderApi } from '@genoffice/project-store'
import type { ProjectBundleApi } from '@genoffice/project-store/bundle-api'

/**
 * The project folder bridge the shell preload exposes (decision 0088), for the
 * home's list of projects and a project's own tab. Absent with an older preload;
 * `@genoffice/ui` reads it through `windowProjectFolderBridge()`. The bundle
 * bridge (decision 0287) is this preload's alone, for home and a project's tab.
 */
declare global {
  interface Window {
    projectFolderApi?: ProjectFolderApi
    projectBundleApi?: ProjectBundleApi
  }
}

export {}
