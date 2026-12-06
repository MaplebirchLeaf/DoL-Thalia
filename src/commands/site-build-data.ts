import { syncSiteData } from '../site/Data';

await syncSiteData(process.env.THALIA_RELEASE_TAG);
