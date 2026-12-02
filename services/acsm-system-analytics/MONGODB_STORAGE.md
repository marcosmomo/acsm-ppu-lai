# System analytics storage

JSON remains the default. MongoDB storage is selected explicitly and uses the
local ACSM-PPU-LAI Mongo configuration:

```env
ACSM_SYSTEM_ANALYTICS_STORAGE=mongodb
ACSM_MONGODB_ENABLED=true
ACSM_MONGODB_URI=mongodb://127.0.0.1:27017
ACSM_MONGODB_DATABASE=acsm_ppu_lai_db
ACSM_MONGODB_USERNAME=<service-user>
ACSM_MONGODB_PASSWORD=<secret>
```

Mongo mode requires `acsm_ppu_lai_db` on loopback MongoDB. The service connects
in read/write runtime mode and verifies that `system_analytics_state` has been
pre-provisioned; it never creates collections, runs `collMod`, or creates
indexes. The read model and analytical result use separate revisioned singleton
documents in that collection, so each compare-and-set save is atomic on the
Windows standalone MongoDB. Stale writers are rejected rather than overwriting
newer state. The service does not require replica-set transactions.

The current read model, managed CPS state, and history are persisted together
in one revisioned singleton document; the latest result and bounded
processed-message keys have their own revisioned document. A single-document
write is atomic on standalone MongoDB. MongoDB's 16 MB document limit applies;
the application must keep the state bounded.

Mongo mode does not read, import, rewrite, or merge the JSON read-model/result
files. A fresh Mongo database starts without those prior JSON results; the
service repopulates its current read model through its normal recovery and
incoming-data flow. The analytics calculation and lifecycle rules are
unchanged. Keep `ACSM_SYSTEM_ANALYTICS_STORAGE=json` to retain the existing
file-backed behavior.
