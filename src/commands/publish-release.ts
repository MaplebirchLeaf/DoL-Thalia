import { loadConfig } from '../config';
import { createReleasePlan } from '../release/Plan';
import { ReleasePublisher } from '../release/Publish';
import { verifyReleaseAssets } from '../release/Verify';
import { withGameVersion } from '../sources/Game';

const config = await loadConfig();
const plan = await createReleasePlan(Bun.env.THALIA_RELEASE_TAG ?? '', config);
const assets = await verifyReleaseAssets(withGameVersion(config, plan.gameVersion), plan.presets);
await new ReleasePublisher(Bun.env.GITHUB_REPOSITORY ?? '', Bun.env.GH_TOKEN ?? '').publish(plan.tag, assets);
