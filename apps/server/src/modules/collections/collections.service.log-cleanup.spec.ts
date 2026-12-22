import type { Mocked } from '@suites/doubles.jest'
import { TestBed } from '@suites/unit'
import { FindOperator, Repository } from 'typeorm'
import { createCollection } from '../../../test/utils/data'
import { CollectionsService } from './collections.service'
import { Collection } from './entities/collection.entities'
import { CollectionLog } from './entities/collection_log.entities'

describe('CollectionsService collection log cleanup', () => {
  let service: CollectionsService
  let collectionRepo: Mocked<Repository<Collection>>
  let collectionLogRepo: Mocked<Repository<CollectionLog>>

  beforeEach(async () => {
    const { unit, unitRef } =
      await TestBed.solitary(CollectionsService).compile()

    service = unit
    collectionRepo = unitRef.get('CollectionRepository')
    collectionLogRepo = unitRef.get('CollectionLogRepository')
  })

  describe('removeOldCollectionLogs', () => {
    it('queries by collection ID without serializing unloaded properties', async () => {
      const collection = createCollection({ id: 42, keepLogsForMonths: 6 })
      expect('ruleGroup' in collection).toBe(true)
      expect(collection.ruleGroup).toBeUndefined()
      collectionLogRepo.find.mockResolvedValue([])

      await service.removeOldCollectionLogs(collection)

      expect(collectionLogRepo.find).toHaveBeenCalledTimes(1)
      const where = collectionLogRepo.find.mock.calls[0][0]?.where as Record<
        string,
        unknown
      >
      expect(where.collection).toEqual({ id: 42 })
      expect(where).not.toHaveProperty('ruleGroup')
      expect(where.timestamp).toBeInstanceOf(FindOperator)
      expect(Object.values(where.collection as object)).not.toContain(undefined)
    })

    it('keeps logs forever when keepLogsForMonths is 0', async () => {
      const collection = createCollection({ id: 7, keepLogsForMonths: 0 })

      await service.removeOldCollectionLogs(collection)

      expect(collectionLogRepo.find).not.toHaveBeenCalled()
      expect(collectionLogRepo.remove).not.toHaveBeenCalled()
    })
  })

  describe('removeAllCollectionLogs', () => {
    it('deletes by collection ID without loading the entity', async () => {
      collectionLogRepo.delete.mockResolvedValue({ raw: [] })

      await service.removeAllCollectionLogs(99)

      expect(collectionRepo.findOne).not.toHaveBeenCalled()
      expect(collectionLogRepo.delete).toHaveBeenCalledWith({
        collection: { id: 99 },
      })
    })
  })
})
