import test from 'node:test';
import assert from 'node:assert/strict';
import {classify,databasePlan,passedSteps} from '../scripts/release-scope.mjs';
test('release classification uses cumulative deployed diff and is conservative',()=>{
 assert.equal(classify(['public/css/client-v3-shop.css','public/images/a.webp']),'visual');
 assert.equal(classify(['public/js/client-v3.js','public/client-v3.html']),'functional');
 assert.equal(classify(['src/index.js','public/js/client-v3.js']),'structural');
 assert.equal(classify(['migrations/999.sql']),'structural');
 assert.equal(classify(['.github/workflows/publicar.yml']),'structural');
});
test('database operations require relevant changes or explicit manual permission',()=>{
 assert.deepEqual(databasePlan({baseline:'sha',paths:['public/js/client-v3.js','src/index.js']}),{migrations:false,catalog:false});
 assert.deepEqual(databasePlan({baseline:'sha',paths:['migrations/999.sql']}),{migrations:true,catalog:false});
 assert.deepEqual(databasePlan({baseline:'sha',paths:['src/lib/v3-release-catalog.js']}),{migrations:false,catalog:true});
 assert.deepEqual(databasePlan({baseline:'',paths:['migrations/999.sql']}),{migrations:false,catalog:false});
 assert.deepEqual(databasePlan({baseline:'sha',paths:[],firstActivation:true}),{migrations:false,catalog:true});
 assert.deepEqual(databasePlan({baseline:'',paths:[],explicitMigrations:true,explicitCatalog:true}),{migrations:true,catalog:true});
});
test('skipped, failed or incomplete PR gates never qualify for reuse',()=>{
 const names=['a','b'];
 assert.equal(passedSteps([{conclusion:'success',steps:[{name:'a',conclusion:'success'},{name:'b',conclusion:'skipped'}]}],names),false);
 assert.equal(passedSteps([{conclusion:'failure',steps:[{name:'a',conclusion:'success'},{name:'b',conclusion:'success'}]}],names),false);
 assert.equal(passedSteps([{conclusion:'success',steps:names.map(name=>({name,conclusion:'success'}))}],names),true);
});
