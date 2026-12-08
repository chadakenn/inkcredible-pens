import assert from 'node:assert/strict'
import {validateUpdateManifest} from '../server/android-updates.mjs'
const valid={versionCode:4,versionName:'0.4.0',sha256:'a'.repeat(64),sizeBytes:1234,filename:'../../secret',notes:'New version'}
assert.equal(validateUpdateManifest(valid).filename,'inkcredible-4-'+valid.sha256+'.apk')
for(const patch of [{versionCode:-1},{versionCode:4.5},{sha256:'../secret'},{sizeBytes:0},{sizeBytes:101*1024*1024},{versionName:'../../secret'}])assert.throws(()=>validateUpdateManifest({...valid,...patch}))
console.log('Private update metadata validation passed')
