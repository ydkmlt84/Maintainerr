import {
  Application,
  MediaItem,
  RuleOperators,
  RulePossibility,
} from '@maintainerr/contracts'
import { RuleComparatorService } from './rule.comparator.service'

const media = { id: '1', title: 'Unsafe candidate', type: 'movie' } as MediaItem

describe('RuleComparatorService Tracearr fail-closed behavior', () => {
  it('quarantines indeterminate media even after an earlier OR match', async () => {
    const getter = {
      get: jest.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(undefined),
    }
    const constants = {
      getValueHumanName: jest.fn().mockReturnValue('value'),
      getCustomValueIdentifier: jest.fn().mockReturnValue({ type: 'number' }),
    }
    const logger = { setContext: jest.fn(), log: jest.fn(), debug: jest.fn() }
    const comparator = new RuleComparatorService(
      getter as never,
      constants as never,
      logger as never,
    )
    const rules = [
      {
        id: 1,
        section: 0,
        ruleJson: JSON.stringify({
          operator: null,
          action: RulePossibility.EQUALS,
          firstVal: [Application.RADARR, 0],
          customVal: { ruleTypeId: 0, value: '1' },
        }),
      },
      {
        id: 2,
        section: 1,
        ruleJson: JSON.stringify({
          operator: RuleOperators.OR,
          action: RulePossibility.EQUALS,
          firstVal: [Application.TRACEARR, 3],
          customVal: { ruleTypeId: 0, value: '0' },
        }),
      },
    ]

    const result = await comparator.executeRulesWithData(
      { name: 'safe', rules, dataType: 'movie' } as never,
      [media],
    )

    expect(result.data).toEqual([])
    expect(result.indeterminateMediaServerIds).toEqual(['1'])
    expect(result.stats[0].result).toBe(false)
  })
})
