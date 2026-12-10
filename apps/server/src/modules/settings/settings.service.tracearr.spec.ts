import { Application } from '../rules/constants/rules.constants'
import { SettingsService } from './settings.service'

describe('SettingsService Tracearr safety', () => {
  const createService = () => {
    const service = Object.create(SettingsService.prototype) as SettingsService
    Object.assign(service, {
      tracearr_url: 'http://tracearr.local',
      tracearr_api_key: 'stored-secret',
      tracearr_server_id: '11111111-1111-4111-8111-111111111111',
      rulesRepo: { find: jest.fn().mockResolvedValue([]) },
      settingsRepo: { findOne: jest.fn(), save: jest.fn() },
      tracearr: { init: jest.fn() },
      eventEmitter: { emit: jest.fn() },
      logger: { error: jest.fn() },
    })
    return service
  }

  it('reuses a stored API key only when the URL is unchanged', () => {
    const service = createService() as unknown as {
      resolveTracearrConfig: (setting: {
        url: string
        api_key?: string
      }) => { apiKey: string } | undefined
    }

    expect(
      service.resolveTracearrConfig({ url: 'http://tracearr.local' }),
    ).toMatchObject({ apiKey: 'stored-secret' })
    expect(
      service.resolveTracearrConfig({ url: 'http://other-tracearr.local' }),
    ).toBeUndefined()
    expect(
      service.resolveTracearrConfig({
        url: 'http://other-tracearr.local',
        api_key: 'replacement',
      }),
    ).toMatchObject({ apiKey: 'replacement' })
  })

  it('blocks removal without deleting rules or stored settings when a rule depends on Tracearr', async () => {
    const service = createService()
    const internals = service as unknown as {
      rulesRepo: { find: jest.Mock }
      settingsRepo: { findOne: jest.Mock; save: jest.Mock }
    }
    internals.rulesRepo.find.mockResolvedValue([
      {
        ruleJson: JSON.stringify({
          firstVal: [Application.TRACEARR, 1],
          action: 0,
        }),
      },
    ])

    await expect(service.removeTracearrSetting()).resolves.toMatchObject({
      status: 'NOK',
      code: 0,
      message: expect.stringContaining('configured rule'),
    })
    expect(internals.settingsRepo.findOne).not.toHaveBeenCalled()
    expect(internals.settingsRepo.save).not.toHaveBeenCalled()
  })
})
