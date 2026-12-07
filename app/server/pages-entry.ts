import nitroWorker from 'nitropack/presets/cloudflare/runtime/cloudflare-pages';
import { sendCatalogGzip } from '@/server/utils/catalogEncoding';
import { boundedClientLogRequest } from '@/server/utils/clientLogBody';
import { legacyApiRetirementResponse } from '@/server/utils/legacyApiRetirement';
import { guardMapAvailabilityRequest } from '@/server/utils/mapAvailabilityRequest';
// Nitro's Pages adapter buffers request bodies before middleware. Retired addresses must
// terminate before that adapter; all other requests retain Nitro's existing implementation.
export default {
  ...nitroWorker,
  async fetch(...args: Parameters<typeof nitroWorker.fetch>) {
    const response = legacyApiRetirementResponse(args[0]);
    if (response) return response;
    const guarded = await guardMapAvailabilityRequest(args[0], args[1]);
    if (guarded instanceof Response) return guarded;
    const request = await boundedClientLogRequest(guarded);
    if (request instanceof Response) return request;
    args[0] = request;
    return sendCatalogGzip(await nitroWorker.fetch(...args));
  },
};
