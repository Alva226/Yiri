const MESSAGES: Array<[RegExp, string]> = [
  [/INVITATION_INVALIDE|Database error saving new user/i,
    "Inscription impossible : ce code d'invitation n'est pas valable (déjà utilisé, expiré ou mal tapé)."],
  [/CHARTE_NON_ACCEPTEE/, 'Tu dois accepter la charte pour créer un compte.'],
  [/already registered|already exists/i, 'Ce numéro a déjà un compte. Connecte-toi.'],
  [/Invalid login credentials/i, 'Numéro ou mot de passe incorrect.'],
  [/Password should be at least/i, 'Le mot de passe doit contenir au moins 8 caractères.'],
  [/PUBLICATION_VIDE/, 'Écris un texte ou ajoute une photo.'],
  [/TEXTE_TROP_LONG/, 'Le texte dépasse 2 000 caractères.'],
  [/TROP_DE_PUBLICATIONS/, 'Limite atteinte : 20 publications par jour.'],
  [/TROP_DE_COMMENTAIRES/, 'Trop de commentaires en peu de temps. Réessaie dans un moment.'],
  [/PHOTOS?_INVALIDES?/, "Une photo n'a pas pu être enregistrée. Réessaie."],
  [/PUBLICATION_INTROUVABLE/, "Cette publication n'est plus disponible."],
  [/duplicate key.*reports/i, 'Tu as déjà signalé ce contenu. Merci.'],
  [/DERNIER_ADMIN/, "Tu es le seul administrateur : nomme d'abord un autre admin."],
  [/ACTION_INTERDITE/, 'Action interdite.'],
  [/MOT_DE_PASSE_TROP_COURT/, 'Le mot de passe doit contenir au moins 8 caractères.'],
  [/PAS_TON_TOUR/, "Ce n'est pas ton tour."],
  [/TOURNOI_COMPLET/, 'Ce tournoi est complet.'],
  [/INSCRIPTIONS_FERMEES/, 'Les inscriptions à ce tournoi sont fermées.'],
  [/PAS_ASSEZ_DE_JOUEURS/, 'Il faut au moins 2 joueurs inscrits pour lancer le tournoi.'],
  [/TOURNOI_INTROUVABLE/, "Ce tournoi n'est plus disponible."],
  [/MATCH_INVALIDE/, 'Ce match ne peut pas être tranché ainsi.'],
  [/TROP_DE_MESSAGES/, 'Doucement : trop de messages en une minute.'],
  [/DE_DEJA_LANCE/, 'Tu as déjà lancé le dé : choisis un pion.'],
  [/LANCE_LE_DE/, "Lance d'abord le dé."],
  [/COUP_INTERDIT/, 'Ce pion ne peut pas bouger avec ce dé.'],
  [/PARTIE_TERMINEE/, 'Cette partie est terminée.'],
  [/DEFI_INDISPONIBLE/, "Ce défi n'est plus disponible."],
  [/ADVERSAIRE_INVALIDE/, 'Tu ne peux pas défier ce membre.'],
  [/TROP_DE_PARTIES/, 'Tu as déjà 5 défis ouverts ou en cours. Termine-en un d\'abord.'],
  [/TROP_TOT/, "Ton adversaire a encore le temps de jouer (24 h après son dernier coup)."],
  [/NON_AUTORISE|permission denied|row-level security/i, "Tu n'as pas le droit de faire cette action."],
  [/Failed to fetch|NetworkError|Load failed|network/i, 'Pas de connexion internet. Réessaie quand le réseau revient.'],
  [/exceeded the maximum allowed size|Payload too large/i, 'Photo trop lourde.'],
];

export function friendlyError(err: unknown): string {
  const text =
    typeof err === 'string'
      ? err
      : err && typeof err === 'object' && 'message' in err
        ? String((err as { message: unknown }).message)
        : '';
  for (const [pattern, message] of MESSAGES) {
    if (pattern.test(text)) return message;
  }
  return "Une erreur s'est produite. Réessaie dans un instant.";
}
