/**
 * Export CSV de la simulation de panne (Excel : séparateur « ; », BOM UTF-8, fins de ligne CRLF,
 * comme les rapports du serveur). Une cellule qui commence par = + - @ est préfixée d'une apostrophe
 * pour qu'Excel ne l'exécute pas comme une formule.
 */
import type { SimulateResult } from '../lib/api';
import type { TFunction } from '../lib/i18n';
import { roleKey } from '../lib/teams';

export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: readonly (readonly unknown[])[]): string {
  return '﻿' + rows.map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n';
}

export interface SimOrigin {
  id: string;
  name: string;
  type: string;
}

type Impacted = SimulateResult['impacted'][number];

/** Responsables à prévenir : « Nom (Rôle), Nom (Rôle) » ; vide si aucun. */
export function ownersLabel(owners: Impacted['owners'], t: TFunction): string {
  return (owners ?? []).map((o) => (roleKey(o.role) ? `${o.name} (${t(roleKey(o.role)!)})` : o.name)).join(', ');
}

/** Lignes : d'abord les éléments choisis (niveau 0), puis les éléments touchés par niveau. */
export function simulationCsv(origins: readonly SimOrigin[], result: SimulateResult, t: TFunction, nameOf: (id: string) => string): string {
  const typeLabel = (type: string) => t(`type.${['application', 'server', 'database', 'document'].includes(type) ? type : 'unknown'}` as 'type.server');
  const header = [
    t('map.csv.role'),
    t('map.csv.type'),
    t('map.csv.name'),
    t('map.csv.id'),
    t('map.csv.depth'),
    t('map.csv.via'),
    t('map.csv.link'),
    t('map.csv.source'),
    t('map.csv.confidence'),
    t('map.criticality'),
    t('map.csv.notify'),
  ];
  const rows: unknown[][] = [header];
  for (const o of origins) rows.push([t('map.csv.origin'), typeLabel(o.type), o.name, o.id, 0, '', '', '', '', '', '']);
  for (const i of result.impacted) {
    rows.push([
      t('map.csv.impacted'),
      typeLabel(i.type),
      i.name,
      i.id,
      i.depth,
      i.via ? nameOf(i.via.from) : '',
      i.via ? t(`map.edge.${i.via.edgeType}` as 'map.edge.calls') : '',
      i.via?.source ?? '',
      i.via ? Math.round(i.via.confidence * 100) : '',
      i.criticality ?? '',
      ownersLabel(i.owners, t),
    ]);
  }
  return toCsv(rows);
}

/**
 * Résumé en texte, à coller dans une demande de changement ou un message : éléments en panne, puis éléments
 * touchés par type, avec niveau, lien, criticité et responsables à prévenir pour les applications.
 */
export function simulationText(origins: readonly SimOrigin[], result: SimulateResult, t: TFunction, nameOf: (id: string) => string): string {
  const lines = [t('map.text.title', { names: origins.map((o) => o.name).join(', ') }), t('map.sim.impacted', { n: result.impacted.length })];
  const groups = ['application', 'server', 'database'];
  const groupOf = (type: string) => (groups.includes(type) ? type : 'other');
  for (const g of [...groups, 'other']) {
    const items = result.impacted.filter((i) => groupOf(i.type) === g);
    if (!items.length) continue;
    lines.push('', `${t(`map.group.${g}` as 'map.group.server')} (${items.length})`);
    for (const i of items) {
      let line = `- ${i.name}`;
      if (i.criticality) line += ` [${i.criticality}]`;
      line += `${t('common.colon')} ${t('map.sim.depth', { n: i.depth })}`;
      if (i.via) line += `, ${t('map.sim.via', { name: nameOf(i.via.from), link: t(`map.edge.${i.via.edgeType}` as 'map.edge.calls') })}`;
      if (i.type === 'application') line += `. ${i.owners?.length ? t('map.text.notify', { names: ownersLabel(i.owners, t) }) : t('map.text.noOwner')}`;
      lines.push(line);
    }
  }
  if (result.unknown.length) lines.push('', t('map.sim.unknown', { n: result.unknown.length }));
  return lines.join('\n') + '\n';
}

/** Fait télécharger un texte (CSV) au navigateur. */
export function downloadText(text: string, filename: string, mime = 'text/csv;charset=utf-8'): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Date du jour pour les noms de fichiers (AAAA-MM-JJ, heure locale). */
export function fileDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Copie un texte. L'API presse-papiers n'existe qu'en https ou sur localhost : sur un serveur interne en http,
 * repli sur une zone de texte cachée et la commande de copie du navigateur. Renvoie false si rien n'a marché.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // repli ci-dessous
  }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.position = 'fixed';
  area.style.opacity = '0';
  document.body.appendChild(area);
  area.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
  }
}
