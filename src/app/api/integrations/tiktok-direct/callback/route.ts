import {getSession} from '@/lib/auth';
import {directCallback} from '@/lib/tiktok-direct-api';
export const runtime='nodejs';
export async function GET(request:Request){return directCallback(request,await getSession());}
