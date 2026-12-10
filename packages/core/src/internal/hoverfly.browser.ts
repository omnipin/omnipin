import type { uploadOnHoverfly as upload } from '../providers/swarm/hoverfly.js'

/** Stand-in for non-Node runtimes, picked by the `default` export condition. */
export const uploadOnHoverfly: typeof upload = async () => {
  throw new Error(
    'Hoverfly uploads go through a local daemon over a UNIX socket and need Node.js.',
  )
}
