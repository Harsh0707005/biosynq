import { parseSkuMasterWorkbook } from '../lib/pricing/parseSkuMasterExcel.ts';
import { resolveSkuMasterXlsxPath } from '../lib/pricing/skuMasterLoader.ts';

const path = resolveSkuMasterXlsxPath();
const master = await parseSkuMasterWorkbook(path);
const codes = Object.keys(master).sort();
console.log(`OK: ${codes.length} SKUs from ${path}`);
for (const code of codes) {
  const s = master[code];
  console.log(
    `${code} | COGS ₹${s.costPerUnit} | CBV ₹${s.competitionMRPPerUnit} | ${s.costType}`,
  );
}
