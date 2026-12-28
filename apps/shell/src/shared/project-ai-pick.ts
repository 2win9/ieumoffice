import {
  AI_PROVIDERS,
  resolveCustomEndpoints,
  type AiSettings,
} from '@genoffice/ai-provider/browser'
import type { WorkAi } from '@genoffice/project-store/work-api'

/**
 * The AI a project has of its own. Main and the project's tab both ask with these settings, so
 * a pick that cannot be used is refused on either side and never replaced by another one.
 */

/** No server: nothing can be asked with these settings */
const withoutServer = (settings: AiSettings): AiSettings =>
  resolveCustomEndpoints({ ...settings, provider: 'custom', customEndpoint: '' })

/** The app's settings with `ai` as the chosen one; null: as they are */
export function settingsWith(settings: AiSettings, ai: WorkAi | null): AiSettings {
  if (!ai) return settings
  const provider = AI_PROVIDERS.find(({ id }) => id === ai.provider)?.id
  const model = ai.model ?? ''
  if (provider === 'custom') {
    const server = settings.customEndpoints?.find(({ id }) => id === ai.endpointId)
    if (!server) return withoutServer(settings)
    return resolveCustomEndpoints({
      ...settings,
      provider,
      customEndpoint: server.id,
      customEndpoints: settings.customEndpoints?.map((one) =>
        one.id === server.id ? { ...one, model } : one,
      ),
    })
  }
  if (!provider) return withoutServer(settings)
  const config = settings.providers[provider]
  return {
    ...settings,
    provider,
    providers: { ...settings.providers, [provider]: { ...config, model } },
  }
}
