import assert from 'node:assert/strict'
import sharp from 'sharp'
import {validateDraft,prepareDraftImage,geminiConfig,draftRequest,parseGeminiDraft} from '../server/listing-draft.mjs'
const good={name:'Cat pen',category:'Pens',tagline:'Cat design',description:'A pen with a cat design.',price:999}
assert.deepEqual(validateDraft(good),{name:good.name,category:good.category,tagline:good.tagline,description:good.description})
assert.throws(()=>validateDraft({...good,category:'Anything'}))
assert.throws(()=>validateDraft({...good,name:''}))
assert.equal(validateDraft({...good,name:'a'.repeat(200)}).name.length,120)
await assert.rejects(()=>prepareDraftImage('not an image'))
const source=await sharp({create:{width:1200,height:600,channels:3,background:'pink'}}).png().toBuffer()
const prepared=await prepareDraftImage(source.toString('base64'))
const meta=await sharp(prepared).metadata()
assert.equal(meta.format,'jpeg')
assert.equal(meta.width,1024)
assert.equal(meta.height,512)
console.log('Listing draft validation and photo bounds passed')

assert.equal(geminiConfig({}),null)
assert.equal(geminiConfig({INKCREDIBLE_GEMINI_API_KEY:'test'}),null)
const config=geminiConfig({INKCREDIBLE_GEMINI_API_KEY:'test',INKCREDIBLE_GEMINI_FREE_TIER_CONFIRMED:'1'})
assert.equal(config.url,'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent')
const request=draftRequest(prepared,'cat')
assert.equal(request.contents[0].parts[1].inlineData.data,prepared.toString('base64'))
assert.equal(request.generationConfig.responseMimeType,'application/json')
assert.equal(request.tools,undefined)
assert.deepEqual(parseGeminiDraft({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(good)}]}}]}),validateDraft(good))
assert.throws(()=>parseGeminiDraft({candidates:[{finishReason:'MAX_TOKENS'}]}))
console.log('Gemini configuration, request and draft parsing passed')
