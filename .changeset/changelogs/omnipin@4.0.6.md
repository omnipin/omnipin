## 4.0.6

### Patch Changes

- Filecoin deploys no longer get stuck reusing data set ID 0; they create a new data set instead.

- Filebase deploys to a bucket that does not exist yet now create it instead of failing with `NoSuchBucket`, and a failed bucket creation reports the Filebase error.
