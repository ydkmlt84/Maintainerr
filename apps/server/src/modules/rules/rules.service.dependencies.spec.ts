import { Application } from './constants/rules.constants'
import { RulesService } from './rules.service'

describe('RulesService provider dependency detection', () => {
  const service = Object.create(RulesService.prototype) as RulesService

  const group = (first: Application, last?: Application) =>
    ({
      rules: [
        {
          ruleJson: JSON.stringify({
            firstVal: [first, 0],
            ...(last ? { lastVal: [last, 0] } : {}),
          }),
        },
      ],
    }) as never

  it.each([Application.TAUTULLI, Application.TRACEARR])(
    'recognizes watch-history application %s',
    (application) => {
      expect(
        service.ruleGroupUsesWatchHistoryProvider(group(application)),
      ).toBe(true)
    },
  )

  it('recognizes a provider used as the comparison value', () => {
    expect(
      service.ruleGroupUsesWatchHistoryProvider(
        group(Application.PLEX, Application.TRACEARR),
      ),
    ).toBe(true)
  })

  it('does not classify unrelated rule groups as watch-history dependent', () => {
    expect(
      service.ruleGroupUsesWatchHistoryProvider(group(Application.PLEX)),
    ).toBe(false)
  })
})
