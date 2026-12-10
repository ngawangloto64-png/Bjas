// Double-blind support: strip identity metadata from Office documents exchanged between
// authors and reviewers (document properties, comment/track-change authors).
const fs = require('fs/promises');
const path = require('path');
const JSZip = require('jszip');

const OOXML = ['.docx', '.xlsx', '.pptx'];

async function anonymiseFile(filePath, alias = 'Anonymous') {
  if (!OOXML.includes(path.extname(filePath).toLowerCase())) return false;
  try {
    const zip = await JSZip.loadAsync(await fs.readFile(filePath));
    const core = zip.file('docProps/core.xml');
    if (core) {
      let xml = await core.async('string');
      xml = xml
        .replace(/<dc:creator>[\s\S]*?<\/dc:creator>/g, `<dc:creator>${alias}</dc:creator>`)
        .replace(/<cp:lastModifiedBy>[\s\S]*?<\/cp:lastModifiedBy>/g, `<cp:lastModifiedBy>${alias}</cp:lastModifiedBy>`);
      zip.file('docProps/core.xml', xml);
    }
    const app = zip.file('docProps/app.xml');
    if (app) {
      let xml = await app.async('string');
      xml = xml.replace(/<Company>[\s\S]*?<\/Company>/g, '<Company></Company>').replace(/<Manager>[\s\S]*?<\/Manager>/g, '<Manager></Manager>');
      zip.file('docProps/app.xml', xml);
    }
    // comment / tracked-change / people authors in Word documents
    for (const name of Object.keys(zip.files).filter((n) => /^word\/(document|comments|commentsExtended|footnotes|endnotes|people)\.xml$/.test(n))) {
      let xml = await zip.file(name).async('string');
      xml = xml.replace(/w:author="[^"]*"/g, `w:author="${alias}"`).replace(/w:initials="[^"]*"/g, 'w:initials="R"')
        .replace(/w15:author="[^"]*"/g, `w15:author="${alias}"`).replace(/w15:userId="[^"]*"/g, 'w15:userId=""');
      zip.file(name, xml);
    }
    await fs.writeFile(filePath, await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
    return true;
  } catch (e) {
    console.warn('[anonymise] could not process', filePath, e.message);
    return false;
  }
}
module.exports = { anonymiseFile };
