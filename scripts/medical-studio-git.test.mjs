/**
 * Passerelle de test : le runner du Hub (`medical_test_run`) n'accepte que des
 * fichiers sous `src/`, `tests/`, `scripts/` ou `dsh-plugins/medical-studio/test/`
 * selon le tool ; les tests du plugin vivent sous `dsh-plugins/medical-studio/test/`.
 * Ce fichier importe les suites Git et guard pour qu'elles soient exécutables ici.
 */
import "../dsh-plugins/medical-studio/test/git.test.mjs";
import "../dsh-plugins/medical-studio/test/guard.test.mjs";
