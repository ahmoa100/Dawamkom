import {appendFileSync} from 'node:fs';

// Loaded only by the synthetic HTTP fixture's server process.
globalThis.fetch = async (url, options) => {
  if (url !== 'https://exp.host/--/api/v2/push/send')
    throw Error('Unexpected destination in isolated push fixture');
  const events = JSON.parse(options.body);
  appendFileSync('.test-expo-push.jsonl', JSON.stringify(events) + '\n');
  return Response.json({data: events.map(() => ({status: 'ok'}))});
};
