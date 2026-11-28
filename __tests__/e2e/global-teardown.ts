import { cleanupFixtures } from './helpers/auth'

export default function globalTeardown() {
  cleanupFixtures()
}
