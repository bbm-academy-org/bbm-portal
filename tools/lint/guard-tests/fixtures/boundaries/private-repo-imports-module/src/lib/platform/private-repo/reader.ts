// VIOLATION under test (spec 633 slice 1, #634): the shared reader reaching into
// one of its consumers. The path map moves ONTO the reader in a follow-up; a
// reader that knows the path map closes that cycle in advance.
import { PATH_MAP_FILE } from '../../path-map/index'
import { TTL } from './ttl'

export const read = () => `${PATH_MAP_FILE}:${TTL}`
