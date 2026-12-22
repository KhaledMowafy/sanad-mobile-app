import { useLocalSearchParams } from 'expo-router';
import { AuthFrame } from '@/components/auth/auth-frame';
import { LegalDocument, type LegalDoc } from '@/components/legal-document';
import { useT } from '@/i18n/use-t';

/** The terms of use and the privacy policy, word for word the website's. */
export default function Legal() {
  const t = useT('legal');
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  const privacy = kind === 'privacy';

  return (
    <AuthFrame title={privacy ? t('privacyTitle') : t('termsTitle')}>
      <LegalDocument doc={t.raw<LegalDoc>(privacy ? 'privacy' : 'terms')} />
    </AuthFrame>
  );
}
