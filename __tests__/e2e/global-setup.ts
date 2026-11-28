import { seedFixtures } from './helpers/auth'

export default function globalSetup() {
  if (!process.env.TEST_CENTER_PASSWORD || !process.env.TEST_AGENCY_PASSWORD) {
    throw new Error('TEST_CENTER_PASSWORD·TEST_AGENCY_PASSWORD 환경변수가 필요합니다')
  }
  seedFixtures()
}
