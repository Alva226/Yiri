export type ProfileKind = 'citoyen' | 'service';
export type MemberRole = 'membre' | 'moderateur' | 'admin';
export type ContentStatus = 'visible' | 'masque';
export type PostCategory = 'general' | 'question' | 'annonce' | 'service' | 'objet_perdu';
export type ReportReason = 'fausse_info' | 'insulte' | 'arnaque' | 'spam' | 'contenu_choquant' | 'autre';

export interface Profile {
  id: string;
  display_name: string;
  kind: ProfileKind;
  home_zone_id: string;
  role: MemberRole;
  is_banned: boolean;
  bio: string | null;
  avatar_path: string | null;
  service_category: string | null;
  service_description: string | null;
  service_prices: string | null;
  service_area: string | null;
  contact_phone: string | null;
  created_at: string;
}

export interface Zone {
  id: string;
  name: string;
  slug: string;
  level: string;
}

export interface AuthorSummary {
  id: string;
  display_name: string;
  kind: ProfileKind;
  avatar_path: string | null;
  service_category: string | null;
  role: MemberRole;
}

export interface Photo {
  path: string;
  width: number | null;
  height: number | null;
}

export interface PostCard {
  id: string;
  zone_id: string;
  author_id: string;
  created_at: string;
  category: PostCategory;
  body: string | null;
  status: ContentStatus;
  like_count: number;
  comment_count: number;
  liked_by_me: boolean;
  author: AuthorSummary;
  photos: Photo[];
}

export interface Comment {
  id: string;
  post_id: string;
  body: string;
  status: ContentStatus;
  created_at: string;
  author: AuthorSummary;
}

export interface Invitation {
  code: string;
  max_uses: number;
  used_count: number;
  note: string | null;
  expires_at: string | null;
  created_at: string;
  created_by_name: string | null;
}

export interface MyInvitation {
  code: string;
  used_count: number;
  max_uses: number;
  expires_at: string | null;
  created_at: string;
  used_by_name: string | null;
}

export interface MemberAdmin {
  id: string;
  display_name: string;
  kind: ProfileKind;
  role: MemberRole;
  is_banned: boolean;
  avatar_path: string | null;
  service_category: string | null;
  created_at: string;
  invited_by: string | null;
  invited_by_name: string | null;
  invitees: number;
}

export interface ModerationItem {
  report_id: string;
  created_at: string;
  reason: ReportReason;
  details: string | null;
  reporter_name: string;
  target_type: 'publication' | 'commentaire' | 'profil' | 'message';
  target_id: string;
  target_text: string | null;
  target_status: string;
  target_author_id: string;
  target_author_name: string;
  open_reports: number;
}

export const CATEGORY_LABELS: Record<PostCategory, string> = {
  general: 'Général',
  question: 'Question',
  annonce: 'Annonce',
  service: 'Service',
  objet_perdu: 'Objet perdu / trouvé',
};

export const REASON_LABELS: Record<ReportReason, string> = {
  fausse_info: 'Fausse information',
  insulte: 'Insulte ou harcèlement',
  arnaque: 'Arnaque',
  spam: 'Publicité abusive / spam',
  contenu_choquant: 'Contenu choquant',
  autre: 'Autre',
};

export const SERVICE_CATEGORIES = [
  'Couture',
  'Coiffure',
  'Mécanique',
  'Électricité',
  'Plomberie',
  'Maçonnerie',
  'Menuiserie',
  'Soudure',
  'Restauration',
  'Boutique / alimentation',
  'Transport / livraison',
  'Réparation téléphone',
  'Cours / soutien scolaire',
  'Santé / pharmacie',
  'Autre',
];
