// Preloaded into scripts/sync-assets by the tests: answers every S3 call from
// FAKE_BUCKET (JSON, key to size) and logs the calls. Nothing leaves the machine.
import { S3Client } from "@aws-sdk/client-s3";

const objects = JSON.parse(process.env.FAKE_BUCKET);
S3Client.prototype.send = async function (command) {
  const { Bucket, Key } = command.input;
  process.stderr.write(`call ${command.constructor.name} ${Bucket} ${Key}\n`);
  if (Key in objects) return { ContentLength: objects[Key] };
  throw Object.assign(new Error("NotFound"), { name: "NotFound", $metadata: { httpStatusCode: 404 } });
};
