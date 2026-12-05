'use strict';

(() => {
  const length = 16;
  const harmonicTracks = new WeakMap();
  let tracks = [], part = 0, source = '', chordMode = false, requestId = 0;
  let tempoHint = '';
  const track = () => tracks[Number(byId('song-track').value)];
  const status = text => { byId('song-status').textContent=text; };
  function folded(n) {
    while(n<base)n+=12;
    while(n>base+15)n-=12;
    return n-base;
  }
  function harmonicGroups(current) {
    if(!harmonicTracks.has(current)){
      const groups=[];
      for(const bar of current.harmony||[]){
        if(!bar.label)continue;
        const chord=globalThis.SongImport.readChords(bar.label)[0];
        if(chord?.notes?.length)groups.push({notes:chord.notes,beat:bar.startBeat,bar:bar.bar,label:bar.label});
      }
      harmonicTracks.set(current,groups);
    }
    return harmonicTracks.get(current);
  }
  function mappingTable(groups, steps) {
    const table=byId('song-note-table');
    table.replaceChildren();
    table.className='song-table';
    groups.forEach((group,i)=>{
      const row=document.createElement('div'), number=document.createElement('b'), text=document.createElement('p');
      number.textContent=group.bar!=null?'小节 '+group.bar:'第 '+(part*length+i+1)+' 组';
      const originals=group.notes.map(label).join('＋');
      const mapped=steps[i].map(pos=>label(base+pos)+' [垫 '+(pos+1)+']').join('＋');
      text.textContent=(group.bar!=null?'候选和弦音 ':'原音 ')+originals+' → '+mapped+(group.label?(group.bar!=null?'；小节和弦候选 ':'；同拍和弦提示 ')+group.label:'')+'。';
      row.append(number,text);table.append(row);
    });
  }
  function remap() {
    const item=lessons.imported, high=byId('song-mode').value==='top';
    item.steps=item.groups.map(group=>{
      const notes=high?[Math.max(...group.notes)]:group.notes;
      return [...new Set(notes.map(folded))].sort((a,b)=>a-b);
    });
    item.text='当前练第 '+(part*length+1)+'–'+(part*length+item.groups.length)+' 组。'+
      (high?'每组取最高音练旋律。':byId('song-mode').value==='harmony'?'每小节练一个估计和弦，未识别的小节跳过。':'同一时刻出现的音请一起按住。')+
      '超出 '+label(base)+'–'+label(base+15)+' 的音只移八度；重合到同一垫的音合并。';
    mappingTable(item.groups,item.steps);
  }
  function loadPart(restoreBeat) {
    const current=track();
    if(!current)return;
    const harmonies=harmonicGroups(current);
    byId('song-harmony').hidden=!current.harmony?.length;
    byId('harmony-mode').disabled=byId('practice-harmony').disabled=!harmonies.length;
    byId('harmony-overview').textContent=(current.harmony||[]).slice(0,16).map(bar=>'第 '+bar.bar+' 小节 '+(bar.label||'待定')).join(' · ')+(current.harmony?.length>16?' …':'')+'。候选按 4/4 拍和所选轨上的音符估计，最多分析前 256 小节。缺少和声信息时可粘贴自己的和弦。';
    if(byId('song-mode').value==='harmony'&&!harmonies.length)byId('song-mode').value='top';
    const harmonic=byId('song-mode').value==='harmony';
    const sequence=harmonic?harmonies:current.groups;
    const total=Math.ceil(sequence.length/length);
    let restored=0;
    if(Number.isFinite(restoreBeat)){
      let i=sequence.findIndex(group=>group.beat>=restoreBeat);
      if(i<0)i=sequence.length-1;
      part=Math.floor(i/length);restored=i%length;
    }
    part=Math.max(0,Math.min(part,total-1));
    const groups=sequence.slice(part*length,(part+1)*length);
    lessons.imported={
      kind:'song',title:source+' / '+current.name,groups,steps:[],remap,
      originalCaption:harmonic?'听和弦原位':'听原音高',
      bpm:Number(byId('song-tempo').value),endBeats:chordMode||harmonic?4:1,
      fingers:'先看外框找到下一组垫。单音按下后松开；和弦用几根手指同时按。展开音符对照可以看到每组的原音名与 PAD 编号。'
    };
    remap();
    let option=byId('exercise').querySelector('option[value="imported"]');
    if(!option){option=document.createElement('option');option.value='imported';byId('exercise').append(option);}
    option.textContent='我的曲子 · '+current.name;
    byId('exercise').value='imported';
    byId('song-part').textContent='第 '+(part+1)+' / '+total+' 段 · 共 '+sequence.length+' 组';
    byId('song-prev').disabled=part===0;byId('song-next').disabled=part===total-1;
    byId('song-settings').hidden=false;
    byId('song-timing').textContent=tempoHint+' 示范按当前 BPM 保持各组的起奏拍距；每段从第一声开始，超过八拍的间隔缩为八拍。';
    reset();
    if(restored){
      step=restored;drawScore();
      byId('feedback').textContent='从之前的位置继续，弹 '+noteSequence()[step]+'。';
    }
  }
  function setMode(){
    const group=lessons.imported.groups[Math.min(step,lessons.imported.groups.length-1)];
    loadPart(group?.beat);
  }
  function install(newTracks,name,isChords,bpm) {
    const playable=newTracks.filter(t=>t.groups?.length);
    if(!playable.length)throw new Error('没有可供练习的音符轨。');
    const select=byId('song-track');
    select.replaceChildren();
    playable.forEach((t,i)=>{
      const opt=document.createElement('option');opt.value=i;opt.textContent=(t.name||'轨道 '+(i+1))+' · '+t.groups.length+' 组';
      select.append(opt);
    });
    tracks=playable;source=name;chordMode=isChords;part=0;
    byId('song-mode').value=isChords?'full':'top';
    const tempo=Number.isFinite(bpm)&&bpm>0 ? bpm:80;
    byId('song-tempo').value=Math.max(20,Math.min(400,Math.round(tempo*10)/10));
    tempoHint=isChords?'每个和弦保留四拍，默认 80 BPM。':Number.isFinite(bpm)?'文件起始速度约 '+Math.round(bpm*10)/10+' BPM，可调练习速度。':'文件没有提供速度，先按 80 BPM 练习。';
    select.disabled=playable.length===1;
    loadPart();status('已载入「'+name+'」，可选轨、试听或开始跟弹。');
  }
  byId('song-file').addEventListener('change',async e=>{
    const file=e.target.files[0];
    if(!file)return;
    const id=++requestId;
    status('正在读取「'+file.name+'」…');
    try{
      if(file.size>8*1024*1024)throw new Error('MIDI 文件上限为 8 MB。');
      const buffer=await file.arrayBuffer();
      if(id!==requestId)return;
      const result=globalThis.SongImport.readMidi(buffer);
      install(result.tracks,file.name,false,result.bpm);
    }catch(error){if(id===requestId)status('读取失败。'+error.message);}
    finally{if(id===requestId)e.target.value='';}
  });
  function readChords(){
    ++requestId;
    try{
      const groups=globalThis.SongImport.readChords(byId('chord-text').value);
      install([{name:'和弦进行',groups}],'我的和弦',true,80);
    }catch(error){status('和弦未载入。'+error.message);}
  }
  byId('use-chords').onclick=readChords;
  byId('chord-example').onclick=()=>{byId('chord-text').value='C Am F G7';readChords();};
  byId('song-track').onchange=()=>{part=0;loadPart();};
  byId('song-mode').onchange=setMode;
  byId('practice-harmony').onclick=()=>{byId('song-mode').value='harmony';setMode();};
  byId('song-tempo').onchange=()=>{
    const input=byId('song-tempo'), bpm=input.valueAsNumber;
    if(!Number.isFinite(bpm)||bpm<20||bpm>400){input.value=lessons.imported.bpm;status('速度请输入 20 到 400 BPM。');return;}
    if(demoRunning)stopDemo();
    lessons.imported.bpm=bpm;status('示范速度已设为 '+bpm+' BPM。');
  };
  byId('song-prev').onclick=()=>{part--;loadPart();};
  byId('song-next').onclick=()=>{part++;loadPart();};
})();
