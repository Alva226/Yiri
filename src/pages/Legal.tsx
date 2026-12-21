import { back } from '../lib/router';

// BROUILLONS à faire valider avant l'ouverture au public.
// Les passages entre [crochets] sont à compléter par Alva.

export function Legal({ kind }: { kind: 'charte' | 'confidentialite' }) {
  return (
    <div className="page legal">
      <button className="link-btn back-link" onClick={() => back()}>
        ← Retour
      </button>
      <article className="card">{kind === 'charte' ? <Charte /> : <Confidentialite />}</article>
    </div>
  );
}

function Charte() {
  return (
    <>
      <h1>Charte d'utilisation de YIRI</h1>
      <p className="muted small">Version pilote — [date de mise en ligne]</p>

      <p>
        YIRI est un réseau réservé aux habitants de Somgandé et à ceux qui y travaillent. Il sert à partager les nouvelles
        utiles du quartier, à s'entraider et à trouver les artisans et commerçants d'à côté. En créant un compte, tu
        acceptes les règles suivantes.
      </p>

      <h2>Ce qui est attendu</h2>
      <ul>
        <li>Publier sous ton vrai nom ou le nom sous lequel le quartier te connaît.</li>
        <li>Rester courtois, y compris en cas de désaccord.</li>
        <li>Vérifier une information avant de la partager, et dire d'où elle vient.</li>
        <li>Demander l'accord des personnes avant de publier leur photo.</li>
      </ul>

      <h2>Ce qui est interdit</h2>
      <ul>
        <li>Les insultes, le harcèlement, les menaces et les propos qui visent une ethnie, une religion ou un groupe.</li>
        <li>Les fausses informations et les rumeurs présentées comme des faits.</li>
        <li>Les arnaques, les ventes illégales et la publicité répétée hors des profils artisans et commerçants.</li>
        <li>La publication du numéro, de l'adresse ou de la photo d'une personne sans son accord.</li>
        <li>
          La diffusion d'informations sur les positions ou les mouvements des forces de défense et de sécurité, et le
          relais d'alertes de sécurité non vérifiées.
        </li>
        <li>Les contenus sexuels, violents ou choquants.</li>
      </ul>

      <h2>Modération</h2>
      <p>
        Chaque membre peut signaler un contenu. Un contenu signalé par trois membres différents est masqué en attendant la
        décision d'un modérateur. Les modérateurs peuvent masquer un contenu ; l'administrateur peut suspendre un compte
        qui ne respecte pas cette charte.
      </p>

      <h2>Responsabilité</h2>
      <p>
        Chaque membre est responsable de ce qu'il publie. Les informations partagées par les membres n'engagent qu'eux.
        [Mentions sur l'éditeur du service : nom ou structure, contact.]
      </p>
    </>
  );
}

function Confidentialite() {
  return (
    <>
      <h1>Politique de confidentialité</h1>
      <p className="muted small">Version pilote — [date de mise en ligne]</p>

      <h2>Qui est responsable de tes données ?</h2>
      <p>[Nom ou structure responsable du traitement], [adresse], joignable à [contact].</p>

      <h2>Quelles données sont collectées ?</h2>
      <ul>
        <li>
          <strong>Ton numéro de téléphone</strong> : il sert uniquement à te connecter. Il n'est jamais affiché aux autres
          membres.
        </li>
        <li>
          <strong>Ton nom, ta photo de profil et ta présentation</strong>, visibles par les membres.
        </li>
        <li>
          <strong>Tes publications, photos, commentaires, « j'aime » et signalements.</strong>
        </li>
        <li>
          Pour les artisans et commerçants : l'activité, les tarifs, la zone et, si tu le choisis, un numéro de contact
          public.
        </li>
        <li>Des données techniques nécessaires au fonctionnement (date de connexion, journaux d'erreurs).</li>
      </ul>
      <p>YIRI ne collecte pas ta position GPS dans cette version.</p>

      <h2>Pourquoi ?</h2>
      <p>
        Pour faire fonctionner le réseau du quartier : t'identifier, afficher tes contenus aux membres, permettre la
        modération. Tes données ne sont ni vendues ni utilisées pour de la publicité ciblée.
      </p>

      <h2>Où sont-elles stockées ?</h2>
      <p>
        Chez l'hébergeur Supabase, sur des serveurs situés en [Europe — préciser la ville]. Les données sont donc
        transférées hors du Burkina Faso. [Préciser les garanties et formalités liées à ce transfert.]
      </p>

      <h2>Combien de temps ?</h2>
      <p>
        Tant que ton compte existe. Quand tu supprimes ton compte (Mon profil → Supprimer mon compte), ton profil, tes
        publications, tes photos et tes commentaires sont effacés immédiatement. Les sauvegardes techniques sont
        écrasées sous [X] jours.
      </p>

      <h2>Tes droits</h2>
      <p>
        Tu peux consulter et corriger tes informations depuis ton profil, et supprimer ton compte à tout moment. Pour toute
        autre demande (copie de tes données, opposition), écris à [contact]. Tu peux aussi saisir l'autorité de protection
        des données personnelles du Burkina Faso [nom officiel à vérifier].
      </p>
    </>
  );
}
