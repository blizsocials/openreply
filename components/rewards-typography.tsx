import catalog from "./rewards-font-catalog.json";
import type {CSSProperties} from "react";

const families=Object.values(catalog).flat();
const styles=[
 {id:"split",label:"Side by side",description:"Brand story and customer action share the screen."},
 {id:"banner",label:"Full-width banner",description:"Lead with a wide campaign image and place the form beneath it."},
 {id:"poster",label:"Centered poster",description:"Use a framed cover and centered copy for a launch or event."},
 {id:"action",label:"Action first",description:"Show the reward, game or signup ahead of the brand story."},
 {id:"quiet",label:"Minimal",description:"Give the copy and form more room with a compact image."},
] as const;
const sizes={headingSize:{label:"Heading size",default:46,min:26,max:76},bodySize:{label:"Body text size",default:16,min:14,max:24}} as const;
export type CampaignDesign = {
 headingFont?:string;bodyFont?:string;headingSize?:number;bodySize?:number;layout?:string;
 finish?:string;alignment?:string;density?:string;artFocus?:string;hideArtwork?:boolean;hideBrandLabel?:boolean;
};
type Typography=CampaignDesign;
const presets=[
 {name:"Editorial",settings:{layout:"poster",headingFont:"Instrument Serif",bodyFont:"DM Sans",headingSize:56,bodySize:17,finish:"paper",alignment:"center",density:"spacious"}},
 {name:"Night showcase",settings:{layout:"banner",headingFont:"Bodoni Moda",bodyFont:"Manrope",headingSize:51,bodySize:16,finish:"night",alignment:"left",density:"spacious"}},
 {name:"Modern shop",settings:{layout:"split",headingFont:"Bricolage Grotesque",bodyFont:"Inter",headingSize:46,bodySize:16,finish:"soft",alignment:"left",density:"balanced"}},
 {name:"Clean launch",settings:{layout:"action",headingFont:"Outfit",bodyFont:"DM Sans",headingSize:42,bodySize:16,finish:"clean",alignment:"left",density:"compact"}},
] as const;
const finishes=[["paper","Editorial paper"],["night","Dark showroom"],["soft","Soft contrast"],["clean","Clean canvas"]];
const alignments=[["left","Left"],["center","Centered"]];
const densities=[["compact","Compact"],["balanced","Balanced"],["spacious","Spacious"]];
const focuses=[["top","Top"],["center","Center"],["bottom","Bottom"]];
const validChoice=(choices:string[][],value:string|undefined,fallback:string)=>choices.some(([key])=>key===value)?value:fallback;
export function pageAppearance(draft:CampaignDesign){
 return {
  "data-finish":validChoice(finishes,draft.finish,"paper"),
  "data-align":validChoice(alignments,draft.alignment,draft.layout==="poster"?"center":"left"),
  "data-density":validChoice(densities,draft.density,"balanced"),
  "data-art-focus":validChoice(focuses,draft.artFocus,"center"),
  "data-art-hidden":Boolean(draft.hideArtwork),
 };
}
const sampleStyles:Record<string,Typography>={
 "demo-ember":{...presets[2].settings},
 "demo-rouge":{...presets[1].settings},
 "demo-vale":{...presets[3].settings},
 "demo-paper":{...presets[0].settings,headingFont:"Libre Baskerville",headingSize:42},
 "demo-still":{layout:"split",headingFont:"Outfit"},
 "demo-market":{layout:"quiet",headingFont:"Bitter",bodyFont:"Work Sans",finish:"soft"},
 "demo-rooftop":{...presets[1].settings,headingFont:"Bebas Neue",headingSize:62},
 "demo-bakery":{layout:"quiet",headingFont:"Zilla Slab",finish:"soft",density:"compact"},
 "demo-gift":{layout:"split",headingFont:"Manrope"},
 "demo-table":{layout:"action",headingFont:"Lora"},
};
function size(settings:Typography,key:keyof typeof sizes){
 const limits=sizes[key], value=Number(settings[key]??limits.default);
 return Number.isFinite(value)?Math.min(limits.max,Math.max(limits.min,value)):limits.default;
}
export function defaultsFor(id:string){return sampleStyles[id]||{}}
export function pageLayout(settings:Typography){
 return styles.some(style=>style.id===settings.layout)?settings.layout:"split";
}
export function pageTypography(settings:Typography):CSSProperties{
 const heading=families.includes(settings.headingFont||"")?settings.headingFont:"Poppins";
 const body=families.includes(settings.bodyFont||"")?settings.bodyFont:"DM Sans";
 return {
  "--reward-heading-family": '"'+heading+'", Poppins, sans-serif',
  "--reward-body-family": '"'+body+'", Montserrat, sans-serif',
  "--reward-heading-size":size(settings,"headingSize")+"px",
  "--reward-body-size":size(settings,"bodySize")+"px",
 } as CSSProperties;
}
export function TypographyEditor({draft,update}:{draft:Typography & {intro?:string;benefit?:string};update:(change:Partial<Typography>)=>void}){
 return <fieldset className="sm:col-span-2 reward-type-editor">
  <legend className="reward-heading text-2xl">Layout and typography</legend>
  <div className="reward-preset-grid" aria-label="Style presets">{presets.map(preset=><button key={preset.name} type="button" className="reward-preset" aria-pressed={Object.entries(preset.settings).every(([key,value])=>draft[key as keyof Typography]===value)} onClick={()=>update(preset.settings)}>
   <span className="reward-style-icon" data-finish={preset.settings.finish} aria-hidden="true"><i/><i/><i/></span><span>{preset.name}</span>
  </button>)}</div>
  <label>Landing page layout<select aria-label="Landing page layout" value={pageLayout(draft)} onChange={event=>update({layout:event.target.value})}>
   {styles.map(style=><option key={style.id} value={style.id}>{style.label}</option>)}
  </select></label>
  <p className="text-sm">{styles.find(style=>style.id===pageLayout(draft))?.description}</p>
  <div className="reward-type-fields">
   {(["headingFont","bodyFont"] as const).map((key,index)=><label key={key}>{index===0?"Heading font":"Body font"}<select aria-label={index===0?"Heading font":"Body font"} value={draft[key]||(index===0?"Poppins":"DM Sans")} onChange={event=>update({[key]:event.target.value})}>
    {Object.entries(catalog).map(([group,names])=><optgroup label={group} key={group}>{names.map(name=><option key={name}>{name}</option>)}</optgroup>)}
   </select></label>)}
   {(Object.keys(sizes) as (keyof typeof sizes)[]).map(key=><label key={key}>{sizes[key].label} ({size(draft,key)} px)<input aria-label={sizes[key].label} type="range" min={sizes[key].min} max={sizes[key].max} value={size(draft,key)} onChange={event=>update({[key]:Number(event.target.value)})}/></label>)}
  </div>
  <div className="reward-type-fields">{([["finish","Page finish",finishes,"paper"],["alignment","Heading and story alignment",alignments,draft.layout==="poster"?"center":"left"],["density","Page spacing",densities,"balanced"],["artFocus","Artwork crop",focuses,"center"]] as const).map(([key,label,choices,fallback])=><label key={key}>{label}<select aria-label={label} value={validChoice(choices,draft[key],fallback)} onChange={event=>update({[key]:event.target.value})}>{choices.map(([id,name])=><option value={id} key={id}>{name}</option>)}</select></label>)}</div>
  <div className="reward-visibility"><label><input type="checkbox" checked={Boolean(draft.hideArtwork)} onChange={e=>update({hideArtwork:e.target.checked})}/> Hide artwork</label><label><input type="checkbox" checked={Boolean(draft.hideBrandLabel)} onChange={e=>update({hideBrandLabel:e.target.checked})}/> Hide brand and campaign label</label></div>
  <div className="reward-type-sample" {...pageAppearance(draft)} style={pageTypography(draft)}>
   <p className="reward-kicker">Type preview</p><p className="reward-brand-title">{draft.intro||"Your campaign headline"}</p><p>{draft.benefit||"Describe what the customer gets and how to take part."}</p>
  </div>
 </fieldset>;
}

