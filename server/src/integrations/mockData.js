// Mock citizen / civil-servant registry used when *_MODE=mock (development & UAT without live APIs)
module.exports = {
  citizens: {
    '11000000001': { cid: '11000000001', name: 'Karma Wangchuk', country: 'Bhutan' },
    '11000000002': { cid: '11000000002', name: 'Pema Choden', country: 'Bhutan' },
    '11000000003': { cid: '11000000003', name: 'Sonam Dorji', country: 'Bhutan' },
    '11000000004': { cid: '11000000004', name: 'Tashi Lhamo', country: 'Bhutan' },
    '11000000005': { cid: '11000000005', name: 'Ugyen Tshering', country: 'Bhutan' },
    '11000000006': { cid: '11000000006', name: 'Dechen Wangmo', country: 'Bhutan' },
    // no BJAS account yet – used to test NDI registration (eKYC)
    '11000000007': { cid: '11000000007', name: 'Kinzang Choden', country: 'Bhutan' },
    '11000000008': { cid: '11000000008', name: 'Tandin Wangdi', country: 'Bhutan' },
  },
  employees: {
    '11000000001': { eid: '200801001', name: 'Karma Wangchuk', agency: 'National Livestock Research Centre', division: 'Animal Nutrition', designation: 'Principal Livestock Officer', academicQualification: 'PhD Animal Science' },
    '11000000002': { eid: '201205044', name: 'Pema Choden', agency: 'Department of Livestock', division: 'Animal Health', designation: 'Veterinary Officer', academicQualification: 'MVSc' },
    '11000000007': { eid: '201906233', name: 'Kinzang Choden', agency: 'Regional Livestock Development Centre, Wangdue', division: 'Animal Health', designation: 'Veterinary Officer', academicQualification: 'BVSc & AH' },
    '11000000003': { eid: '201502117', name: 'Sonam Dorji', agency: 'National Livestock Research Centre', division: 'Dairy', designation: 'Livestock Officer', academicQualification: 'MSc Dairy Science' },
  },
};
