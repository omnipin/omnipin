---
"omnipin": patch
---

Filebase deploys to a bucket that does not exist yet now create it instead of failing with `NoSuchBucket`, and a failed bucket creation reports the Filebase error.
