import {
  BasicResponseDto,
  TracearrServer,
  TracearrSetting,
} from '@maintainerr/contracts'
import { useMemo, useState } from 'react'
import { PostApiHandler } from '../../../utils/ApiHandler'
import Alert from '../../Common/Alert'
import Modal from '../../Common/Modal'

interface TracearrSettingsModalProps {
  settings?: TracearrSetting
  onCancel: () => void
  onUpdate: (settings: TracearrSetting) => void
}

const normalizeUrl = (url: string) => url.trim().replace(/\/+$/, '')

const TracearrSettingsModal = ({
  settings,
  onCancel,
  onUpdate,
}: TracearrSettingsModalProps) => {
  const originalUrl = normalizeUrl(settings?.url ?? '')
  const originalServerId = settings?.server_id ?? ''
  const [url, setUrl] = useState(originalUrl)
  const [apiKey, setApiKey] = useState('')
  const [serverId, setServerId] = useState(originalServerId)
  const [servers, setServers] = useState<TracearrServer[]>([])
  const [testedFingerprint, setTestedFingerprint] = useState<
    string | undefined
  >(
    settings?.url && settings.server_id
      ? `${originalUrl}\n<stored>\n${originalServerId}`
      : undefined,
  )
  const [testing, setTesting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{
    type: 'info' | 'error'
    text: string
  }>()

  const normalizedUrl = normalizeUrl(url)
  const usesStoredKey = !apiKey && normalizedUrl === originalUrl
  const credentialFingerprint = `${normalizedUrl}\n${
    usesStoredKey ? '<stored>' : apiKey
  }`
  const fingerprint = `${credentialFingerprint}\n${serverId}`
  const hasCredentials = Boolean(normalizedUrl && (apiKey || usesStoredKey))
  const canSave = Boolean(
    hasCredentials && serverId && testedFingerprint === fingerprint && !saving,
  )
  const selectedServerMissing = useMemo(
    () =>
      Boolean(serverId && !servers.some((server) => server.id === serverId)),
    [serverId, servers],
  )

  const payload = (includeServer = true): TracearrSetting => ({
    url: normalizedUrl,
    ...(apiKey ? { api_key: apiKey } : {}),
    ...(includeServer && serverId ? { server_id: serverId } : {}),
  })

  const invalidateDiscovery = (clearServer: boolean) => {
    setServers([])
    setTestedFingerprint(undefined)
    if (clearServer) setServerId('')
    setMessage(undefined)
  }

  const testAndDiscover = async () => {
    if (!hasCredentials || testing) return

    setTesting(true)
    setMessage(undefined)
    try {
      const connection = await PostApiHandler<BasicResponseDto>(
        '/settings/test/tracearr',
        payload(false),
      )
      if (connection.code !== 1) {
        throw new Error(connection.message || 'Failed to connect to Tracearr')
      }

      const discovered = await PostApiHandler<TracearrServer[]>(
        '/settings/tracearr/servers',
        payload(false),
      )
      setServers(discovered)
      const nextServerId = discovered.some((server) => server.id === serverId)
        ? serverId
        : discovered.length === 1
          ? discovered[0].id
          : ''
      setServerId(nextServerId)
      setTestedFingerprint(
        nextServerId ? `${credentialFingerprint}\n${nextServerId}` : undefined,
      )
      setMessage({
        type: discovered.length ? 'info' : 'error',
        text: discovered.length
          ? 'Connected. Select the Tracearr server that matches this media server.'
          : 'Connected, but Tracearr did not return any managed servers.',
      })
    } catch (error) {
      setTestedFingerprint(undefined)
      setMessage({
        type: 'error',
        text:
          error instanceof Error
            ? error.message
            : 'Failed to connect to Tracearr',
      })
    } finally {
      setTesting(false)
    }
  }

  const save = async () => {
    if (!canSave) return

    setSaving(true)
    setMessage(undefined)
    try {
      const response = await PostApiHandler<BasicResponseDto>(
        '/settings/tracearr',
        payload(),
      )
      if (response.code === 1) {
        onUpdate({ url: normalizedUrl, server_id: serverId })
      } else {
        setMessage({
          type: 'error',
          text: response.message || 'Failed to save Tracearr',
        })
      }
    } catch {
      setMessage({ type: 'error', text: 'Failed to save Tracearr' })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      title="Tracearr Settings"
      size="lg"
      onCancel={onCancel}
      hideCancelButton
      onOk={save}
      okText={saving ? 'Saving...' : 'Save Changes'}
      okDisabled={!canSave}
      onSecondary={testAndDiscover}
      secondaryText={testing ? 'Testing...' : 'Test & discover servers'}
      secondaryButtonType="success"
      secondaryDisabled={!hasCredentials || testing}
    >
      {message && <Alert type={message.type} title={message.text} />}

      <p className="mb-5 text-sm text-zinc-400">
        Connect Maintainerr to the Tracearr public API. Stored API keys are
        never returned to the browser.
      </p>

      <div className="form-row">
        <label htmlFor="tracearr-url" className="text-label">
          URL
        </label>
        <div className="form-input">
          <div className="form-input-field">
            <input
              id="tracearr-url"
              type="url"
              value={url}
              placeholder="http://tracearr:3000"
              onChange={(event) => {
                setUrl(event.target.value)
                invalidateDiscovery(true)
              }}
            />
          </div>
        </div>
      </div>

      <div className="form-row">
        <label htmlFor="tracearr-api-key" className="text-label">
          {settings?.url ? 'New API key' : 'API key'}
        </label>
        <div className="form-input">
          <div className="form-input-field">
            <input
              id="tracearr-api-key"
              type="password"
              value={apiKey}
              placeholder={
                settings?.url ? 'Leave blank to keep stored key' : ''
              }
              autoComplete="new-password"
              onChange={(event) => {
                setApiKey(event.target.value)
                invalidateDiscovery(true)
              }}
            />
          </div>
        </div>
      </div>

      {(servers.length > 0 || serverId) && (
        <div className="form-row">
          <label htmlFor="tracearr-server" className="text-label">
            Managed server
          </label>
          <div className="form-input">
            <div className="form-input-field">
              <select
                id="tracearr-server"
                value={serverId}
                onChange={(event) => {
                  const nextServerId = event.target.value
                  setServerId(nextServerId)
                  setTestedFingerprint(
                    nextServerId
                      ? `${credentialFingerprint}\n${nextServerId}`
                      : undefined,
                  )
                }}
              >
                <option value="">Select a server</option>
                {servers.map((server) => (
                  <option key={server.id} value={server.id}>
                    {server.name}
                  </option>
                ))}
                {selectedServerMissing && (
                  <option value={serverId}>Currently selected server</option>
                )}
              </select>
            </div>
          </div>
        </div>
      )}
    </Modal>
  )
}

export default TracearrSettingsModal
