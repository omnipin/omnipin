---
"@omnipin/filebase-upload": patch
---

Sign bucket creation with a valid `x-amz-date` (it ended in `ZZ`, so Filebase rejected every `createBucket` with 403), and throw the S3 error when bucket creation fails instead of failing silently. `BucketAlreadyOwnedByYou` counts as success. Ported from omnipin/filebase-upload#6 by @schmidsi.
