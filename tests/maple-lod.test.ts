import {expect,it} from 'vitest';
import {mapleNearBand} from '../src/maple-lod';
import {TREE_DEFAULTS} from '../src/tree-placement';
it('uses the fir default 8 m switch centered in a 5 m transition band',()=>{
  expect(mapleNearBand(TREE_DEFAULTS)).toEqual({start:5.5,end:10.5});
});
it('follows live fir distance/band settings and keeps zero-width shader bounds finite',()=>{
  expect(mapleNearBand({lodDistance:12,lodBand:4})).toEqual({start:10,end:14});
  expect(mapleNearBand({lodDistance:8,lodBand:0})).toEqual({start:8,end:8.001});
  expect(mapleNearBand({lodDistance:5,lodBand:20})).toEqual({start:0,end:15});
});
