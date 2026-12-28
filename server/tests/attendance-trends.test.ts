import {it,expect} from 'vitest';
import {trends,totals} from '../../client/src/attendance-trends';

it('weights marks by student count and compares adjacent weeks across years',()=>{
 const result=trends('2027-01-02',[
 {date:'2027-01-02',present:1,late:0,absent:0},
 {date:'2026-12-27',present:0,late:1,absent:2},
 {date:'2026-12-26',present:3,late:0,absent:1},
 {date:'2026-12-19',present:1,late:0,absent:0}
 ]);
 expect(result.current.rate).toBe(50);
 expect(result.prior.rate).toBe(75);
 expect(result.change).toBe(-25);
 expect(result.days.filter(d=>d.rate===null)).toHaveLength(26);
});
it('distinguishes zero attendance from missing marks',()=>{
 expect(totals([{present:0,late:0,absent:1}]).rate).toBe(0);
 expect(trends('2026-09-08',[])).toMatchObject({change:null,current:{rate:null}});
});
