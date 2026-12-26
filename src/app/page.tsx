import { getCurrentUser } from '@/lib/auth';
import AuthScreen from '@/components/AuthScreen';
import NomadicApp from '@/components/NomadicApp';

export const dynamic = 'force-dynamic';

/** Entry: server-side session check (same source as GET /api/auth/me). */
export default async function Home() {
  let user = null;
  try {
    user = await getCurrentUser();
  } catch {
    user = null;
  }
  return user ? <NomadicApp user={user} /> : <AuthScreen />;
}
