const { MongoClient } = require("mongodb");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const root = path.resolve(__dirname, "../..");

const sources = [
    {
        cpsId: "cpslai2",
        database: "cpslai2_db",
        file: "cpslai2-physical-sensor-validation-v2.jsonl"
    },
    {
        cpsId: "cpslai3",
        database: "cpslai3_db",
        file: "cpslai3-physical-sensor-validation-v1.jsonl"
    }
];

function sha256(value) {
    return crypto.createHash("sha256")
        .update(value)
        .digest("hex");
}

function prepare(source) {
    const filePath = path.join(
        root, "node-red", "lai", "diagnostics", source.file
    );

    const buffer = fs.readFileSync(filePath);
    const content = buffer.toString("utf8")
        .replace(/^\uFEFF/, "");

    const documents = [];

    for (const [index, line] of content.split(/\r?\n/).entries()) {
        if (!line.trim()) continue;

        const record = JSON.parse(line);

        if (record.cpsId !== source.cpsId) {
            throw new Error(
                `Unexpected CPS at ${source.file}:${index + 1}`
            );
        }

        const timestamp = record.collectedAt
            ? new Date(record.collectedAt)
            : null;

        const id = sha256(
            source.cpsId + "\n" +
            source.file + "\n" +
            line
        );

        documents.push({
            _id: id,
            cpsId: source.cpsId,
            experimentId: record.experimentId || null,
            eventType: record.eventType || null,
            collectedAt: record.collectedAt || null,
            collectedAtUtc:
                timestamp && !isNaN(timestamp.getTime())
                    ? timestamp : null,
            evidenceOrigin: "PHYSICAL_VALIDATION",
            sourceFile: source.file,
            sourceLine: index + 1,
            rawSha256: sha256(line),
            importedAt: new Date(),
            record
        });
    }

    return {
        source,
        documents,
        fileSha256: sha256(buffer)
    };
}

async function main() {
    // Validate both files before writing.
    const prepared = sources.map(prepare);

    const client = new MongoClient(
        "mongodb://127.0.0.1:27017",
        { serverSelectionTimeoutMS: 5000 }
    );

    try {
        await client.connect();

        for (const item of prepared) {
            const { source, documents, fileSha256 } = item;

            const collection = client
                .db(source.database)
                .collection("physical_validation_records");

            const before = await collection.countDocuments();

            let inserted = 0;
            let existing = 0;

            for (let i = 0; i < documents.length; i += 100) {
                const batch = documents.slice(i, i + 100);

                const result = await collection.bulkWrite(
                    batch.map(doc => ({
                        updateOne: {
                            filter: { _id: doc._id },
                            update: { $setOnInsert: doc },
                            upsert: true
                        }
                    })),
                    { ordered: true }
                );

                inserted += result.upsertedCount;
                existing += result.matchedCount;
            }

            const after = await collection.countDocuments();

            const batches = documents.filter(
                d => d.eventType === "BATCH_SNAPSHOT"
            ).length;

            console.log(JSON.stringify({
                cpsId: source.cpsId,
                database: source.database,
                collection: collection.collectionName,
                file: source.file,
                fileSha256,
                sourceRecords: documents.length,
                batchSnapshots: batches,
                countBefore: before,
                inserted,
                alreadyExisting: existing,
                countAfter: after
            }, null, 2));
        }
    } finally {
        await client.close();
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
