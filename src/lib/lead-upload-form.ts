/** Shared by the drop handler and picker: choosing a file never imports it. */
export const LEAD_FILE_ACCEPT = ".csv,.xlsx,.xls,.xlsm";
export type LeadFileInfo = {name:string;size:number};
export function leadFileError(files:LeadFileInfo[]) {
  if(files.length!==1)return "Choose one CSV or Excel file at a time.";
  const file=files[0];
  if(!/\.(csv|xlsx|xls|xlsm)$/i.test(file.name))return "Use a CSV or Excel file (.csv, .xlsx, .xls or .xlsm).";
  if(!file.size)return "This file is empty. Choose a file with lead information.";
  const excel=!/\.csv$/i.test(file.name),limit=(excel?20:200)*1024*1024;
  return file.size>limit?`This ${excel?'Excel':'CSV'} file exceeds ${excel?20:200} MB. ${excel?'Export a larger workbook as CSV.':'Split it into smaller CSV files.'}`:"";
}
export function filenameListName(name:string) {
  return (name.split(/[\\/]/).at(-1)||"").replace(/\.(csv|xlsx|xls|xlsm)$/i,"").replace(/[_]+/g," ").trim().slice(0,200)||"Lead list";
}
export function leadSourceChoices(existing:string[]=[]) {
  const enablement=existing.find(s=>/^enablement(?:data)?$/i.test(s.trim()))||"Enablement";
  return [{label:"Enablement",value:enablement},{label:"Website leads",value:"Website leads"},{label:"Purchased leads",value:"Purchased leads"},{label:"Referrals",value:"Referrals"}];
}
export function selectedFileFields(name:string, previousName:string|undefined, groupName:string, source:string, existingSources:string[]=[]) {
  return {groupName:!groupName.trim()||(previousName&&groupName===filenameListName(previousName))?filenameListName(name):groupName,
    source:source.trim()?source:/enablement/i.test(name)?leadSourceChoices(existingSources)[0].value:""};
}
