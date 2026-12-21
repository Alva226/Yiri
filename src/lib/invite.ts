export function inviteLink(code: string): string {
  return `${window.location.origin}/#/inscription?code=${code}`;
}

export function inviteMessage(code: string, zoneName = 'Somgandé'): string {
  return (
    `Je t'invite sur YIRI, le réseau des habitants de ${zoneName} : les nouvelles du quartier, ` +
    `l'entraide et les artisans d'à côté, au même endroit.\n\n` +
    `Ton code d'invitation : ${code}\n` +
    `Inscris-toi ici : ${inviteLink(code)}\n\n` +
    `Le code ne marche qu'une fois, garde-le pour toi.`
  );
}

export function whatsappShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** Copie dans le presse-papiers ; renvoie false si le téléphone refuse. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
