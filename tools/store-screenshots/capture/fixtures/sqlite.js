/** No database in a browser. Everything the pictures show is swapped in above this. */
import {quiet} from "../../../foldable-shots/fixtures/quiet";

const statement = () => quiet({}, () => quiet({}, () => null));
const database = quiet({
    getAllSync: () => [], getFirstSync: () => null, execSync: () => {},
    runSync: () => ({changes: 0, lastInsertRowId: 0}),
    prepareSync: statement, withTransactionSync: (task) => task()
});

export const openDatabaseSync = () => database;
export const openDatabaseAsync = async () => database;
export const deleteDatabaseSync = () => {};
export const backupDatabaseSync = () => {};
