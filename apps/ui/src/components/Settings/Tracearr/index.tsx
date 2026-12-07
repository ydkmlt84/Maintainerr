import {
  BasicResponseDto,
  TracearrServer,
  TracearrSetting,
} from '@maintainerr/contracts'
import { useEffect, useState } from 'react'
import GetApiHandler, {
  DeleteApiHandler,
  PostApiHandler,
} from '../../../utils/ApiHandler'
import Alert from '../../Common/Alert'
import Button from '../../Common/Button'
import { InputGroup } from '../../Forms/Input'
import { SelectGroup } from '../../Forms/Select'

const TracearrSettings = () => {
  const [url, setUrl] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [serverId, setServerId] = useState('')
  const [servers, setServers] = useState<TracearrServer[]>([])
  const [configured, setConfigured] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()

  useEffect(() => {
    void GetApiHandler<TracearrSetting>('/settings/tracearr').then(
      (setting) => {
        setUrl(setting.url ?? '')
        setServerId(setting.server_id ?? '')
        setConfigured(Boolean(setting.url && setting.server_id))
      },
    )
  }, [])

  const payload = (): TracearrSetting => ({
    url: url.replace(/\/+$/, ''),
    api_key: apiKey,
    ...(serverId ? { server_id: serverId } : {}),
  })

  const test = async () => {
    setBusy(true)
    setMessage(undefined)
    try {
      const result = await PostApiHandler<BasicResponseDto>(
        '/settings/test/tracearr',
        payload(),
      )
      if (!result.code) throw new Error(result.message ?? 'Connection failed')
      const discovered = await PostApiHandler<TracearrServer[]>(
        '/settings/tracearr/servers',
        payload(),
      )
      setServers(discovered ?? [])
      if (discovered?.length === 1) setServerId(discovered[0].id)
      setMessage({
        ok: true,
        text: `Connected to Tracearr ${result.message}. Select the matching media server, then save.`,
      })
    } catch (error) {
      setMessage({
        ok: false,
        text: error instanceof Error ? error.message : 'Connection failed',
      })
    } finally {
      setBusy(false)
    }
  }

  const save = async () => {
    setBusy(true)
    try {
      const result = await PostApiHandler<BasicResponseDto>(
        '/settings/tracearr',
        payload(),
      )
      setMessage({
        ok: result.code === 1,
        text: result.message ?? 'Save failed',
      })
      if (result.code === 1) setConfigured(true)
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const result =
        await DeleteApiHandler<BasicResponseDto>('/settings/tracearr')
      if (result.code === 1) {
        setUrl('')
        setApiKey('')
        setServerId('')
        setServers([])
        setConfigured(false)
      }
      setMessage({
        ok: result.code === 1,
        text: result.message ?? 'Remove failed',
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <title>Tracearr settings - Maintainerr</title>
      <div className="section">
        <div className="flex items-center gap-3">
          <img
            src={`${import.meta.env.VITE_BASE_PATH || ''}/icons_logos/tracearr.svg`}
            alt=""
            className="h-10 w-10 rounded bg-zinc-200 p-1"
          />
          <div>
            <h3 className="heading">Tracearr Settings</h3>
            <p className="description">
              Public API v2 watch history. API keys are never returned to the
              browser.
            </p>
          </div>
        </div>
      </div>
      {message && (
        <Alert type={message.ok ? 'info' : 'error'} title={message.text} />
      )}
      <div className="section">
        <InputGroup
          label="Tracearr URL"
          name="tracearr_url"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="http://tracearr:3000"
          required
        />
        <InputGroup
          label={
            configured ? 'New API key (required to change settings)' : 'API key'
          }
          name="tracearr_api_key"
          type="password"
          value={apiKey}
          onChange={(event) => setApiKey(event.target.value)}
          autoComplete="new-password"
          required
        />
        {(servers.length > 0 || serverId) && (
          <SelectGroup
            label="Managed server"
            name="tracearr_server_id"
            value={serverId}
            onChange={(event) => setServerId(event.target.value)}
            required
          >
            <option value="">Select a server</option>
            {servers.map((server) => (
              <option key={server.id} value={server.id}>
                {server.name}
              </option>
            ))}
            {serverId && !servers.some((server) => server.id === serverId) && (
              <option value={serverId}>Currently selected server</option>
            )}
          </SelectGroup>
        )}
        <div className="actions mt-5 flex justify-end gap-3">
          {configured && (
            <Button
              buttonType="danger"
              onClick={() => void remove()}
              disabled={busy}
            >
              Remove
            </Button>
          )}
          <Button
            buttonType="success"
            onClick={() => void test()}
            disabled={busy || !url || !apiKey}
          >
            {busy ? 'Working...' : 'Test & discover servers'}
          </Button>
          <Button
            buttonType="primary"
            onClick={() => void save()}
            disabled={busy || !url || !apiKey || !serverId}
          >
            Save Changes
          </Button>
        </div>
      </div>
    </>
  )
}

export default TracearrSettings
