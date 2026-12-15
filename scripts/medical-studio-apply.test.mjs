/**
 * Passerelle de test : le runner du Hub (`medical_test_run`) n'accepte que des
 * fichiers sous `src/`, `tests/` ou `scripts/`, alors que les tests du plugin
 * vivent à côté de lui sous `dsh-plugins/medical-studio/test/`. Ce fichier
 * importe la suite d'écriture des fiches pour qu'elle soit exécutable par le
 * Hub — sans dupliquer les tests, qui restent la seule source de vérité.
 */
import "../dsh-plugins/medical-studio/test/apply.test.mjs";
