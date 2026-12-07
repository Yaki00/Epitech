import { describe, expect, it } from 'vitest';
import { csvCell, simulationCsv, simulationText, toCsv } from './exportCsv';
import { translate } from '../lib/i18n';
import type { Key } from '../lib/i18n';

describe('exportCsv', () => {
  it('échappe le séparateur, les guillemets et les retours à la ligne', () => {
    expect(csvCell('simple')).toBe('simple');
    expect(csvCell('a;b')).toBe('"a;b"');
    expect(csvCell('dit "oui"')).toBe('"dit ""oui"""');
    expect(csvCell('ligne1\nligne2')).toBe('"ligne1\nligne2"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(0)).toBe('0');
  });

  it('neutralise les formules Excel', () => {
    expect(csvCell('=SOMME(A1)')).toBe("'=SOMME(A1)");
    expect(csvCell('+33')).toBe("'+33");
    expect(csvCell('-1')).toBe("'-1");
    expect(csvCell('@cmd')).toBe("'@cmd");
  });

  it('BOM, « ; » et CRLF', () => {
    expect(toCsv([['a', 'b'], ['c;d', 'e']])).toBe('﻿a;b\r\n"c;d";e\r\n');
  });

  it('origines puis éléments touchés, avec niveau et lien', () => {
    const t = (k: Key, v?: Record<string, string | number>) => translate('fr', k, v);
    const csv = simulationCsv(
      [{ id: 'server:s1', name: 'srv-1', type: 'server' }],
      {
        impacted: [{ id: 'application:a', name: 'Appli; A', type: 'application', depth: 1, via: { edgeType: 'runs_on', from: 'server:s1', source: 'apm', confidence: 1 } }],
        byType: { application: ['application:a'] },
        unknown: [],
      },
      t,
      (id) => (id === 'server:s1' ? 'srv-1' : id),
    );
    const lines = csv.slice(1).trimEnd().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[0].split(';').slice(-2)).toEqual(['Criticité', 'À prévenir']);
    expect(lines[1]).toBe('Origine;Serveur;srv-1;server:s1;0;;;;;;');
    expect(lines[2]).toBe('Touché;Application;"Appli; A";application:a;1;srv-1;Hébergement;apm;100;;');
  });

  it('responsables et criticité : colonnes du CSV et résumé texte à coller', () => {
    const t = (k: Key, v?: Record<string, string | number>) => translate('fr', k, v);
    const result = {
      impacted: [
        {
          id: 'application:a',
          name: 'Appli A',
          type: 'application' as const,
          depth: 1,
          via: { edgeType: 'uses_db', from: 'database:b', source: 'drawio', confidence: 0.8 },
          criticality: 'Haute',
          owners: [
            { name: 'Marc', kind: 'person' as const, role: 'owner' as const },
            { name: 'Équipe X', kind: 'team' as const, role: 'support' as const },
          ],
        },
        { id: 'application:c', name: 'Appli C', type: 'application' as const, depth: 2, via: { edgeType: 'calls', from: 'application:a', source: 'apm', confidence: 1 }, criticality: null, owners: [] },
        { id: 'server:s', name: 'srv-s', type: 'server' as const, depth: 1, via: null, criticality: null, owners: [] },
      ],
      byType: {},
      unknown: [],
    };
    const nameOf = (id: string) => ({ 'database:b': 'Base B', 'application:a': 'Appli A' })[id] ?? id;
    const origins = [{ id: 'database:b', name: 'Base B', type: 'database' }];
    const csv = simulationCsv(origins, result, t, nameOf).slice(1).trimEnd().split('\r\n');
    expect(csv[2].endsWith(';Haute;"Marc (Responsable), Équipe X (Support)"') || csv[2].endsWith(';Haute;Marc (Responsable), Équipe X (Support)')).toBe(true);
    const text = simulationText(origins, result, t, nameOf);
    expect(text).toBe(
      [
        'Simulation de panne : Base B',
        '3 éléments touchés',
        '',
        'Applications (2)',
        '- Appli A [Haute] : Niveau 1, via Base B (Accès base). À prévenir : Marc (Responsable), Équipe X (Support)',
        '- Appli C : Niveau 2, via Appli A (Appel). Responsable non renseigné',
        '',
        'Serveurs (1)',
        '- srv-s : Niveau 1',
        '',
      ].join('\n'),
    );
  });
});
