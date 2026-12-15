import {MARKETING_RELEASE} from '@/lib/marketing-release';
/** Public build identity only. No account, configuration or database details. */
export function GET(){return Response.json({product:'IG Lead Suite',release:MARKETING_RELEASE},{headers:{'Cache-Control':'no-store'}});}
