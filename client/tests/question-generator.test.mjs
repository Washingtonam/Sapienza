import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculate, generate } from '../src/question-generator.ts';

const starter = {level:'JSS 2',early:false,numeric:['Linear equations','Percentages','Area'],packs:[]};
test('math variants have unique prompts, valid choices and one correct answer',()=>{
  for(const difficulty of ['Easy','Medium','Hard','']){
    const set=generate(starter,'',difficulty,30);
    assert.equal(set.length,30);
    assert.equal(new Set(set.map(q=>q.questionText)).size,set.length);
    for(const q of set){
      assert.ok(Number.isInteger(Number(q.correctAnswer)));
      if(q.type==='multiple_choice'){
        assert.equal(new Set(q.options).size,q.options.length);
        assert.ok(q.options.includes(q.correctAnswer));
      }else assert.equal(q.options.length,0);
    }
  }
});
test('generated answers solve equations and percentage problems',()=>{
  for(let i=0;i<100;i++){
    const [eq,x]=calculate('Linear equations','JSS 1',false,'Medium');
    const [a,b,c]=eq.match(/\d+/g).map(Number);
    assert.equal(a*x+b,c);
    const [pct,y]=calculate('Percentages','Primary 6',false,'Easy');
    const [p,n]=pct.match(/\d+/g).map(Number);
    assert.equal(y,p*n/100);
  }
});
test('small topic sets stop at available facts and exclude used prompts',()=>{
  const source={...starter,numeric:[],packs:[{topic:'Element symbols',pairs:[['Na','sodium'],['Cu','copper'],['K','potassium'],['Fe','iron']]}]};
  const result=generate(source,'Element symbols','Easy',30);
  assert.equal(result.length,4);
  assert.equal(result.find(r=>r.questionText.includes('copper')).correctAnswer,'Cu');
  assert.deepEqual(generate(source,'','Easy',1,result.map(q=>q.questionText)),[]);
});
