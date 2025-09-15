export const bulkData = async (req: MyUserRequest, res: express.Response) => {
  let { code } = req.query;
  try {
    const jsonString = req.body.title;
    const trimmedString = jsonString.slice(1, -1);
    const title = JSON.parse(trimmedString);
    const createdBy =
      req.user.parentsId === null
        ? { createdBy: req.user.companyCode }
        : { createdBy: req.user.parentsId };
    if (code.toString().length === 0)
      return helper.generateErr(res, "code is not blank!", 400);
    if (req.files.length === 0)
      return helper.generateErr(res, "upload_file is not blank!", 400);
    if (!req.body.title)
      return helper.generateErr(res, "title is not blank!", 400);
    if (!req.body.requiredField)
      return helper.generateErr(res, "requiredField is not blank!", 400);
    // if (!req.body.spocId)
    //   return helper.generateErr(res, "spocId is not blank!", 400);
    // if (!req.body.spocName)
    //   return helper.generateErr(res, "spocName is not blank!", 400);

    let dataArray: any = [];
    let csvData: any = [];
    let filename = `${req.files[0].destination}/${req.files[0].filename}`;
    if (!filename)
      return helper.generateErr(res, "upload_file is not blank!", 400);
    if (req.files[0].mimetype == "text/csv") {
      let excelDataArray = await csvtojson().fromFile(filename);
      csvData.push(excelDataArray); // Convert object to array
      let temp = [];
      temp = csvData[0];

      dataArray = temp?.map((dat: any) => ({
        ...dat,
        "Select SPOC": req.body.spocId,
      })); // Remove the first element (header row)
    } else {
      const serviceResults = await excelToJson({
        sourceFile: filename,
        columnToKey: {
          "*": "{{columnHeader}}",
        },
      });
      let temp = [];
      temp = Object.values(serviceResults)[0]; // Convert object to array
      temp.shift(); // Remove the first element (header row)

      dataArray = temp?.map((dat: any) => ({
        ...dat,
        "Select SPOC": dat["Select Spoc"] || dat["Select SPOC"],
      }));

      if (!dataArray.length) {
        return helper.generateSucc(res, GlobalMessage.DATA_SAVED, {
          successData: 0,
          skipCount: 0,
          overWriteCount: 0,
          overWriteData: [],
          errorData: [],
        });
      }
      const allAreEmpty = dataArray
        .map((data: any) => Object.values(data))
        ?.flat()
        ?.every((value: string) => String(value)?.trim() == ""); // this every willl return true if all the values in that array is empty
      if (allAreEmpty) {
        return helper.generateSucc(res, GlobalMessage.DATA_SAVED, {
          successData: 0,
          skipCount: 0,
          overWriteCount: 0,
          overWriteData: [],
          errorData: [],
        });
      }
    }

    const layout: any = await ClientLayout.aggregate([
      {
        $match: {
          createdBy: createdBy.createdBy,
          name: "Client Module",
        },
      },
    ]);
    let moduleType = code == "0" ? "Skip" : code == "1" ? "Overwrite" : "";
    let data: { status: number; msg: string } = {
      status: 401,
      msg: "Failed to create data",
    };

    const tempDataArray = await getDataWithMatchOrKeys(dataArray, title);
    const modal = "Clients";
    const dataArrayPromise = tempDataArray.map(async (dat: any) => {
      if (dat["Select SPOC"] == "") return { ...dat, "Select SPOC": null };
      const spocName = dat["Select SPOC"]?.split("-")?.shift();
      const contactId = spocName.slice(4);
      const contactObjectId = await Contacts.findOne({ contactId });
      if (!contactObjectId) return { ...dat, "Select SPOC": null };
      const [firstName] = await getKeysValue(
        contactObjectId?._id,
        "First Name",
        "Contacts"
      );
      const [lastName] = await getKeysValue(
        contactObjectId?._id,
        "Last Name",
        "Contacts"
      );
      return {
        ...dat,
        registerSpocId: contactObjectId?._id,
        "Select SPOC": `CN00${contactId}-${firstName?.value?.trim()}-${lastName?.value?.trim()}`,
      };
    });
    const dataArrayNew = await Promise.all(dataArrayPromise);
    switch (code) {
      case "0":
        await uploadExcelSkip(req, res, dataArrayNew, layout, modal);
        break;
      case "1":
        await uploadExcelOverwrite(req, res, dataArrayNew, layout, modal);
        break;
      default:
        break;
    }
    return data;
  } catch (err) {
    console.log(err);
    return res
      .status(500)
      .json({ message: GlobalMessage.ERROR_WHILE_FEATCHING_DATA, err });
  }
};

export const uploadExcelSkip = async (req: MyUserRequest, res: express.Response, dataArray: any[], layout: any[], modal: string) => {
    try {
        // console.log("I am in upload Skip...",dataArray);
        let errorData = [];
        let successData = [];
        let newDatas = [];
        // Get createdBy based on user parentsId
        const createdBy = req.user.parentsId === null ? { createdBy: req.user.companyCode } : { createdBy: req.user.parentsId };
        // Parse uniqueField from request body
        const uniqueFieldString = req.body.uniqueField;
        const uniqueField = uniqueFieldString.slice(1, -1);
        const uniqueFields = JSON.parse(uniqueField);
        // const policies = {}
        //Remove duplicates Spouse on dataArray
        const inLaws = [], totalParent = [];
        let firstEl, allowedGroup = [];
        if(modal == "Employee" && dataArray[0]["Member Type"] == "Dependent") {
            dataArray.forEach((data) => {
                const rel = data['Relationship With Employee'].toLowerCase()
              
                if(['father', "mother"].includes(data['Relationship With Employee'].toLowerCase())) {
                    if(!inLaws.length && !totalParent.length && !firstEl) {
                        firstEl = rel
                    }
                    totalParent.push(rel)
                }
                if(['father in law', 'mother-in-law', "mother in law", "father-in-law"].includes(data['Relationship With Employee'].toLowerCase())) {
                    if(!inLaws.length && !totalParent.length && !firstEl) {
                        firstEl = rel
                    }
                    inLaws.push(rel)
                }
            })
            if(inLaws.length > totalParent.length) {
                allowedGroup = [...inLaws]
            }else if(inLaws.length < totalParent.length){
                allowedGroup = [...totalParent]
            }else {
                if(firstEl?.includes('in law') || firstEl?.includes('in-law')) {
                    allowedGroup = [...inLaws]
                }else {
                    allowedGroup = [...totalParent]
                }
            }
          
        }
        
        if(modal == "Employee") {
            const newDataArray  = removeDuplicateRelationInCsv(dataArray)
            dataArray = newDataArray.filteredData
            newDataArray?.removedData?.map((removeData)=>{
                errorData.push({errorMessage: `Duplicate relation or Invalid relation.`,...removeData})
            })

        //commented due to fixes needed
           const newData = await checkChildCount(dataArray)
           dataArray = newData.filteredData
           newData?.removedData?.map((removeData)=>{
            errorData.push({errorMessage: `RelationShip ${removeData["Relationship With Employee"]} relation exceeds the limit.`,...removeData})
        })
        }
        // Remove duplicates from dataArray based on uniqueFields
        const uniqueData = removeDuplicatesByFields(dataArray, uniqueFields);
        errorData.push(...uniqueData.removedData);
        // Parse requiredField from request body
        const requiredFieldString = req.body.requiredField;
        const requiredFieldSlice = requiredFieldString.slice(1, -1);
       
        const requiredField = JSON.parse(requiredFieldSlice);
       

        let keyField = '';
        if (modal === 'Contacts') {
            keyField = 'Mobile';
        } else if (modal === 'Clients') {
            keyField = 'Organization Email';
        } else if(modal == "Employee") {
            keyField = "Official Email"
        }

        const emps = {};
        // Iterate through uniqueData.filteredData
        for (let newData of uniqueData.filteredData) {
            // Check if all required fields are present in newData
            try {
                // write static registered address in client
                if(modal == "Contacts") {
                    const orgId = newData["organisation Id"] ? newData["organisation Id"]: "";
                    const id = orgId ? orgId.split("EV00"): "";
                    if(id) {
                        const clientDetail = await Client.findOne({clientId: id})
                        if(clientDetail) {
                        const [orgName] = await getKeysValue(clientDetail._id, 'Organization', "Clients")
                        newData["organisation Id"] = clientDetail?._id?.toString();
                        newData["organisation label"] = orgName?.value;
                        newData["organisation Name"] = ""
                        }else {
                            newData['organisation label'] = "None of these"
                            newData['organisation Id'] = "None of these"
                        }
                    }else {
                        newData['organisation label'] = "None of these"
                        newData['organisation Id'] = "None of these"
                    }
                }
                if(modal === "Clients"){
                    newData["Location Name"] = "Registered Address"
                    newData["Location Type"] = "Registered Address"
                }
                const isFieldsPresent = requiredField.every(field => newData[field]);
                if (!isFieldsPresent) {
                    const fieldName = requiredField.find(field => !newData[field]);
                    const errorMessage = `Required field is blank${fieldName ? `: ${fieldName}` : ''}. Please provide required values.`;
                    errorData.push({ errorMessage, ...newData });
                    continue;
                }
 
                const validData =  validateData(newData, requiredField);
                const dateFormat = req.body.dateFormat;
                const formattedData = await formatDate(newData, dateFormat);
                if (validData !== true) {
                    // console.log('valid data', validData)
                    errorData.push({ errorMessage: `Invalid data provided for the keys: ${validData}. Please provide valid values.`, ...newData });
                    continue;
                }
                
                if(modal === 'Contacts') {
                    const isValid = validateContactBulkUploadFields(newData)
                    if(isValid !== true) {
                        errorData.push({ errorMessage: `Invalid data provided for the keys: ${isValid}. Please provide valid values.`, ...newData });
                        continue;
                    }
                }
                if(modal === 'Clients') {

                    const isValid = validateClientBulkUploadFields(newData)
                    // console.log('checking keys, clients', isValid)
                    if(isValid !== true) {
                     
                        errorData.push({ errorMessage: `Invalid data provided for the keys: ${isValid}. Please provide valid values.`, ...newData });
                        continue;
                    }
                }

                if(modal == "Employee" && typeof newData['Date Of Birth'] == 'string') {
                    errorData.push({errorMessage: `Invalid data provided for the keys: Date of birth. Please provide valid values.`, ...newData})
                    continue;
                }
          
                if(modal == 'Employee' && newData["Member Type"]?.toLowerCase() != "dependent") {
                    const isValid = validateEmployeeBulkUploadFields(newData)
                     if(isValid !== true) {
                      
                        errorData.push({ errorMessage: `Invalid data provided for the keys: ${isValid}. Please provide valid values.`, ...newData });
                        continue;
                    }
                }

                if(modal == "Employee" && newData["Member Type"]?.toLowerCase() == "dependent") {
                    const isValid = validateDependentBulkUploadFields(newData)
                     if(isValid !== true) {
                       
                        errorData.push({ errorMessage: `Invalid data provided for the keys: ${isValid}. Please provide valid values.`, ...newData });
                        continue;
                    }

                    const empId = newData["Primary Employee"]?.slice(5)
                    const employee = await Employee.findOne({employeeId:parseInt(empId)})
                    if(!employee) {
                        errorData.push({ errorMessage: `Primary employee doesn't Exists`, ...newData });
                        continue;
                    }
                    const FamilyMember = await FamilyDetails.findOne({employeeId:employee._id})
                    if(newData["Relationship With Employee"]?.toLowerCase()  !== "son" && newData["Relationship With Employee"]?.toLowerCase()  !== "daughter"){
                        const policyD = await Policy.findOne({'policyCase.policyNumber': newData?.policyId})
                        // const alreadyAssignedMembers = FamilyMember.members.map((member) => member?._id?.toString())
                        const empPolicy = employee.policy.find((emp) => emp.policyId?.toString() == policyD?._id?.toString());
                        if(!empPolicy) {
                            errorData.push({errorMessage: "Policy is not assigned to its Primary employee", ...newData})
                            continue;
                        }
                        const empDeps = empPolicy.member.map((member) => member?.id?.toString())
                        const alreadyExistsRelations = FamilyMember.members.filter((member) => empDeps.includes(member?._id?.toString()))
                     
                        let exists = false
                        const existingRelations = alreadyExistsRelations.map((member) => member?.relationWithEmployee?.toLowerCase())
                        if (existingRelations) {
                            const relationships = ["wife", "husband", "father", "mother", "father-in-law", "mother-in-law"];
                            if(existingRelations.includes(newData["Relationship With Employee"]?.toLowerCase())) {
                                exists = true
                            }
                            alreadyExistsRelations?.forEach((item) => {
                                const relation = item.relationWithEmployee?.toLowerCase();
                                const newRelation = newData["Relationship With Employee"]?.toLowerCase();
                                if (relation == newRelation) {
                                    exists = true;
                                }
                            });
                        }
                        if(exists){
                            errorData.push({ errorMessage: `RelationShip ${newData["Relationship With Employee"]} is Already Exists.`, ...newData })
                            continue;
                        }
                        if(policyD?.planType?.setOfParents == 'single' && ["father-in-law", "mother-in-law", "father in law", "mother in law", "father", "mother"].includes(newData["Relationship With Employee"]?.toLowerCase())) {
                            const currentRelation = newData["Relationship With Employee"]?.toLowerCase()
                            if((["father-in-law", "mother-in-law", "father in law", "mother in law"].includes(currentRelation) && (existingRelations.includes('father') && existingRelations.includes('mother'))) || !allowedGroup.includes(currentRelation)) {
                                errorData.push({errorMessage: `Relationship ${newData['Relationship With Employee']} is not allowed`})
                                continue;
                            }
                            if((["father", "mother"].includes(currentRelation) && (existingRelations.includes('father-in-law') && existingRelations.includes('mother-in-law') && existingRelations.includes('father in law') && existingRelations.includes('mother in law'))) || !allowedGroup.includes(currentRelation)) {
                                errorData.push({errorMessage: `Relationship ${newData['Relationship With Employee']} is not allowed`})
                                continue;
                            }
                        }
                    }
                    if((newData["Relationship With Employee"]?.toLowerCase()  == "son" || newData["Relationship With Employee"]?.toLowerCase()  == "daughter")){
                        const policyD = await Policy.findOne({'policyCase.policyNumber': newData?.policyId})
                        const basicConfig = policyD?.planType.basicConfig
                        const isChildAllowed =  basicConfig?.split("1C").length - 1        
                        if (FamilyMember) {            
                            const childArray = FamilyMember.members?.filter((item) =>  item.relationWithEmployee?.toLowerCase() === "son" ||  item.relationWithEmployee?.toLowerCase()=== "daughter");                 
                            if(isChildAllowed <=  childArray?.length){
                                errorData.push({ errorMessage: `RelationShip ${newData["Relationship With Employee"]} relation exceeds the limit.`, ...newData })
                                continue;
                            }
                        }

                        if(emps[newData["Primary Employee"]]){
                            const existingEmployees = emps[newData["Primary Employee"]]
                            const everythingSame = existingEmployees.find((emp) => emp["First Name"] == newData["First Name"] && emp["Last Name"] == newData["Last Name"] && emp["Relationship With Employee"] == newData["Relationship With Employee"])
                            if(everythingSame) {
                                errorData.push({errorMessage: `Relationship ${newData["Relationship With Employee"]} relation exceeds the limit.`, ...newData})
                                continue;
                            }
                            emps[newData["Primary Employee"]] = [...emps[newData["Primary Employee"]], {...newData}]
                        }else {
                            emps[newData["Primary Employee"]] = [{...newData}];
                        }

                    }

                }
 
                const existingData = await getKeyValueFromDb(keyField, modal, newData[keyField]);
                if (existingData.length > 0) {
                    errorData.push({ errorMessage: `Data already exists for ${keyField} ${newData[keyField]} was skipped.`, ...newData });
                    continue;
                }
 
                // Add to new data list for processing
                newDatas.push({ ...formattedData, ...createdBy });
 
            } catch (error) {
                console.error("Error processing newData:", error);
                errorData.push({ errorMessage: `Error processing newData: ${error.message}`, ...newData });
            }
        }
        // Call dataSkipNew function to process newDatas
        const result: any = await dataSkipNew(req, res, newDatas, layout, modal);
        errorData.push(...result.errorData);
        successData.push(...result.successData);
        if (successData.length !== 0 || errorData.length !== 0) {
            // Return success message with successData and errorData counts
            return helper.generateSucc(res, GlobalMessage.DATA_SAVED, { successData: successData.length, skipCount: errorData.length, overWriteCount: 0, overWriteData: [], errorData });
        } else {
            // Return error message if no data is saved
            return helper.generateErr(res, "Data Not Saved!");
        }
    } catch (error) {
        console.log(error);
        return res.status(500).json({ message: GlobalMessage.SERVER_ERROR });
    }
};

export const uploadExcelOverwrite = async (req: MyUserRequest, res: express.Response, dataArray: any[], layout: any[], modal: string) => {
    try {
        // Check if uniqueField is provided and is not blank
        if (req.body.uniqueField === `[]` || req.body.uniqueField === `[""]` || req.body.uniqueField === `["",""]` || !req.body.uniqueField) {
            return helper.generateErr(res, "uniqueField key is not blank!", 400)
        }
        // Initialize arrays to hold different types of data
        let errorData = [];
        let successData = [];
        let overWriteData = [];
        let newDatas = [];
        // Parse uniqueField from string to JSON
        const uniqueFieldString = req.body.uniqueField
        const uniqueField = JSON.parse(uniqueFieldString.slice(1, -1));
        // Remove duplicates from dataArray using uniqueField
        const uniqueData = await removeDuplicatesByFields(dataArray, uniqueField)
        errorData.push(...uniqueData.removedData);
        // Iterate over filtered data to validate and process each item
        const matchedDataArray = await Promise.all(uniqueData.filteredData.map(async (newData: any) => {
            // Parse requiredField from string to JSON
            const requiredField = JSON.parse(req.body.requiredField.slice(1, -1));
            // Check if all required fields are present in newData
            const isFieldsPresent = requiredField.every(field => field in newData);
            if (!isFieldsPresent) {
                // If any required field is missing, add an error errorMessage and remove the item from newData
                const fieldName = requiredField.find(field => !(field in newData));
                const errorMessage = `Required field is blank${fieldName ? `: ${fieldName}` : ''}. Please provide required values.`;
                errorData.push({ errorMessage, ...newData });
                for (let prop in newData) {
                    if (newData.hasOwnProperty(prop)) {
                        delete newData[prop];
                    }
                }
            } else {
                // If all required fields are present, validate the data and format the date
                const validData = await validateData(newData, requiredField);
                const newObj = await formatDate(newData, req.body.dateFormat);
                if (validData !== true) {
                    // If the data is invalid, add an error message and remove the item from newData
                    errorData.push({ errorMessage: `Invalid data provided for the keys: ${validData}. Please provide valid values.`, ...newData });
                    for (let prop in newData) {
                        if (newData.hasOwnProperty(prop)) {
                            delete newData[prop];
                        }
                    }
                } else {
                    // If the data is valid, add it to newDatas
                    newDatas.push(newData)
                    return newDatas
                }
            }
        }));
        // Overwrite the data and add the results to the respective arrays
        let overwrite: any = await dataOverwrite(req, modal, newDatas, layout);
        errorData.push(...overwrite.errorData);
        successData.push(...overwrite.successData);
        overWriteData.push(...overwrite.overWriteData);
        // If any data was processed, return the results, otherwise return an error message
        if (successData.length !== 0 || errorData.length !== 0 || overWriteData.length !== 0) {
            return helper.generateSucc(res, GlobalMessage.DATA_SAVED, { successData: successData.length, skipCount: errorData.length, overWriteCount: overWriteData.length, overWriteData, errorData });
        } else {
            return helper.generateErr(res, "Data Not Saved!");
        }
    } catch (error) {
        console.log(error);
        return res.status(500).json({ message: GlobalMessage.SERVER_ERROR });
    }
};
export const dataOverwrite = async (req: MyUserRequest, modal: string, dataArray: any, layout: any[]) => {
    try {
        let errorData = [];
        let successData = [];
        let overWriteData = [];
        const createdBy = req.user.parentsId === null ? { createdBy: req.user.companyCode } : { createdBy: req.user.parentsId }
        const uniqueFieldString = req.body.uniqueField
        const uniqueField = uniqueFieldString.slice(1, -1);
        const u = JSON.parse(uniqueField)
        const matchedDataArray1 = await Promise.all(dataArray.map(async (newData: any, index) => {
            // delete newData.message;
            const a = Object.keys(newData)
            const b = Object.values(newData)
            const requiredFieldString = req.body.requiredField
            const requiredFieldSlice = requiredFieldString.slice(1, -1);
            const requiredField = JSON.parse(requiredFieldSlice)

            let matchedFields = {};
            for (const [i, key] of a.entries()) {
                let keys = u;
                // ["Mobile", "Email", "Office Email", "Office Phone Number"];
                if (newData.hasOwnProperty(key)) {
                    for (const fieldKey of keys) {
                        if (newData.hasOwnProperty(fieldKey)) {
                            matchedFields[fieldKey] = newData[fieldKey];
                        }
                    }
                }
            }
            const skipDataPromises = Object.entries(matchedFields).map(async ([field, value]) => {
                return await getSkipValue(req, modal, { field: field }, { values: value });
            });
            const skipDataArray = await Promise.all(skipDataPromises);
            const skipData = skipDataArray.flat();
            // console.log(skipData, newData, "skipData");
            if (skipData.length !== 0) {
                const df = req.body.dateFormat
                const newObj = await formatDate(newData, df);
                let updateObj;
                const Client = { Client: req.body.Client };
                updateObj = Client ? { ...newObj, ...Client } : { ...newObj };
                overWriteData.push({ errorMessage: `Data already exists. data overwrite this keys:${skipData[0].field}`, ...newObj });
                // console.log(newObj, "aa");
                let filterPersonalAdd
                if (modal === "Employee") {
                    filterPersonalAdd = filterPersonalAddressKeys(newData);
                }
                if (modal === "Clients") {
                    let spocName = { "Select SPOC": req.body.spocName }
                    newData = { ...newData, ...spocName }
                    filterPersonalAdd = filterSpocAddressKeys(newData, req.body.spocId);
                }
                console.log('inside skip data', newData)
                await patchOverwriteValue(req, modal, layout, skipData[0]._id, updateObj, filterPersonalAdd)
                Object.keys(newData).forEach(prop => delete newData[prop]);
            } else {
                const data: any = await getContactId(req, modal)
                // Contact.find({ createdBy: createdBy.createdBy }).sort({ contactId: -1 }).limit(1);
                let contactId
                let filterPersonalAdd
                let familyDetails
                if (modal === "Contacts") {
                    contactId = (data.length !== 0) ? data[0].contactId + 1 + index : index + 1;
                } else if (modal === "Clients") {
                    contactId = (data.length !== 0) ? data[0].clientId + 1 + index : index + 1;
                    let spocName = { "Select SPOC": req.body.spocName }
                    newData = { ...newData, ...spocName }
                    filterPersonalAdd = filterSpocAddressKeys(newData, req.body.spocId);
                }
                else {
                    contactId = (data.length !== 0) ? data[0].employeeId + 1 + index : index + 1;
                    const member = newData["Member Type"];
                    const upperCaseMember = member.toUpperCase();
                    if (upperCaseMember === "DEPENDENT") {
                        const primary = newData["Primary Employee"];
                        let firstPart = primary.slice(0, 5);  // Extract the characters from index 0 to 4 (exclusive)
                        let employeeId = primary.slice(5);    // Extract the characters from index 5 to the end
                        if (firstPart !== "EMP00" || !primary || !newData["policyId"]) {
                            const errorMessage = "DEPENDENT data not valid for the following key(s): Primary Employee , policyId. Please provide correct values.";
                            errorData.push({
                                message: errorMessage,
                                ...newData
                            });
                            Object.keys(newData).forEach(prop => delete newData[prop]);
                            return errorData
                        } else {
                            familyDetails = getRelationshipAndPrimary(newData);
                            let Id = await Employee.findOne({ createdBy: createdBy.createdBy, employeeId: parseInt(employeeId) });
                            let data = { "Member Type": upperCaseMember, "Primary Employee": Id ? Id._id : primary }
                            newData = { ...newData, ...data }
                            filterPersonalAdd = filterPersonalAddressKeys(newData);
                        }
                    } else {
                        // Remove the "Primary Employee" field
                        delete newData["Primary Employee"];
                        let data = { "Member Type": upperCaseMember }
                        newData = { ...newData, ...data }
                        filterPersonalAdd = filterPersonalAddressKeys(newData);
                        familyDetails = getRelationshipAndPrimary(newData);
                    }

                }
                const df = req.body.dateFormat;
                const newObj = await formatDate(newData, df);
                let updateObj;
                const Client = { Client: req.body.Client };
                updateObj = Client ? { ...newObj, ...Client } : { ...newObj };
                console.log('checking update objec', updateObj)
                const saveData = await saveQuery(req, layout, updateObj, contactId, modal, filterPersonalAdd, familyDetails);
                successData.push(newObj);
                return newData;
            }

        }));
        console.log('success data', successData)
        return { successData, errorData, overWriteData }
    } catch (error) {
        console.log(error);
        return
    }
};

export const dataSkipNew = async (req: MyUserRequest, res: express.Response, dataArray: any[], layout: any[], modal: string) => {
    try {
       
        let errorData = [];
        let successData = [];
        // Determine who created the request
        const createdBy = req.user.parentsId === null ?  { createdBy: req.user.companyCode } : { createdBy: req.user.parentsId };
        // Parse unique field from request body
        const uniqueFieldString = req.body.uniqueField;
        const uniqueField = JSON.parse(uniqueFieldString.slice(1, -1));
        // Process each data item in dataArray

        const assignedPolicies = []
        const matchedDataArray = await Promise.all(dataArray.map(async (newData: any, index) => {
            const policyD = await Policy.findOne({'policyCase.policyNumber': newData?.policyId})

            if(newData?.policyId && !policyD) {
                errorData.push({errorMessage: "Invalid policy Number", ...newData})
                return
            }
            // Get keys and values from the new data
            const keys = Object.keys(newData);
            const values = Object.values(newData);
            // Find matching fields in the new data
  
            const countryRegex = new RegExp(`\\b${newData.Country || newData.country}\\b`, 'i');
            const stateRegex = new RegExp(`\\b${newData.State || newData.state}\\b`, 'i');
            const cityRegex = new RegExp(`\\b${newData.City || newData.city}\\b`, 'i');
            const countryExists = await Countries.findOne({name: {$regex: countryRegex}})


            if(modal === 'Clients'){ 
              
                const result = newData["Salary Brackets"]!==""?parseSalaryBracket(newData["Salary Brackets"]) : newData["Salary Brackets"];
                if(result == "Collapsing Value") {
                    errorData.push({errorMessage: "Invalid Salary Bracket format", ...newData})
                    return
                }
                newData["Salary Brackets"] = result

                // organisation name is must in clients
                if(!newData["Organization"]) {
                    errorData.push({errorMessage: "Organization is required", ...newData})
                    return
                }

            }
            let employeesSalaryBracket;
            if(modal == "Employee" && !!newData["Salary Bracket"] && !!newData["Salary"]) {
                const [min, max] = newData["Salary Bracket"].split("-")
                const salary = +newData["Salary"]
                if(+min > salary || +max < salary) {
                    errorData.push({errorMessage: "Salary Bracket and Salary Mismatched", ...newData})
                    return;
                }
            }
            if(modal == "Employee" && !!newData["Salary Bracket"]) {
                employeesSalaryBracket = newData["Salary Bracket"]
                const {localInformation: {currency, countryCurrencyCode}} = (req.user as any)
                const currencyBreakdown = currency?.split(' ')
                const currencySymbolOnly = currencyBreakdown?.pop()
                const currencyString = currencyBreakdown?.pop() 
                // console.log('salary bracket', newData['Salary Bracket'], currencyString, currencySymbolOnly)

                const languageTag = currencyString ? `en-${countryCurrencyCode}` : "en";
                // console.log('printing out language tag', languageTag, countryCurrencyCode)
                const formatter = Intl.NumberFormat(languageTag, {
                    style: "currency",
                    currency: currencyString,
                    maximumFractionDigits: 0
                })
                const [minSalary, maxSalary] = newData["Salary Bracket"]?.split('-')
                
                const formattedMin = formatter.format(+minSalary), 
                      formattedMax = formatter.format(+maxSalary),
                      currencySymbol = formatter.formatToParts()[0].value;

                const finalMin = formattedMin.replace(currencySymbol, currencySymbol + " "),
                      finalMax = formattedMax.replace(currencySymbol, currencySymbol + " ");
                      if(maxSalary == "Above" || maxSalary == "above" || maxSalary == "ABOVE") {
                        newData["Salary Bracket"] = `${finalMin} - Above`
                      }else {
                          newData["Salary Bracket"] = `${finalMin} - ${finalMax}`
                      }
               
            }
            
            if(!countryExists && (newData["Country"] || newData["country"])) {
                const errorMessage = "Country does not exists"
                errorData.push({errorMessage: errorMessage, ...newData})
                return;
            }
           

            // checking if state exists
            const stateExists = await States.findOne({country_name: {$regex: countryRegex}, name: {$regex: stateRegex}})
           
            if(!stateExists && (newData["State"] || newData["state"])) {
                const errorMessage ="State does not exists"
                errorData.push({errorMessage: errorMessage, ...newData})
                return;
            }
            // checking if city exists
            const cityExists = await Cities.findOne({country_name: {$regex: countryRegex}, state_name: {$regex: stateRegex}, name: {$regex: cityRegex}})
         
            if(!cityExists && (newData["City"] || newData["city"])) {
                const errorMessage ="city does not exists"
                errorData.push({errorMessage: errorMessage, ...newData})
                return;
            }



            let matchedFields = {};
            for (const [i, key] of keys.entries()) {
               
                if (uniqueField.includes(key)) {
                    matchedFields[key] = newData[key];
                }
            }
           
            // Get skipped values for the matched fields
            const skipDataPromises = Object.entries(matchedFields).map(([field, value]) =>
                getSkipValue(req, modal, { field: field }, { values: value })
            );
            const skipDataArray = await Promise.all(skipDataPromises);
            const skipData = skipDataArray.flat();
         
            // If data already exists, add to errorData and delete from newData
            if (skipData.length !== 0) {
                errorData.push({ errorMessage: `Data already exists for the following field(s): ${skipData[0].field}. Please provide different values.`, ...newData });
                Object.keys(newData).forEach(prop => delete newData[prop]);
            } else {
                // If data is new, process it based on the modal type
                const data: any = await getContactId(req, modal);
                let contactId, filterPersonalAdd, familyDetails;
                if (modal === "Contacts") {
                    contactId = (data.length !== 0) ? data[0].contactId + 1 + index : index + 1;
                } else if (modal === "Clients") {
                    contactId = (data.length !== 0) ? data[0].clientId + 1 + index : index + 1;
                    // let spocName = { "Select SPOC": req.body.spocName };
                    newData = { ...newData };
                    const ownershipPresent = ownershipData.find((ownership: {[key: string]: string}) => ownership.id == newData["Ownership"])
                    if(!ownershipPresent) {
                        errorData.push({errorMessage: "Ownership does not present", ...newData})
                        return;
                    }
                    filterPersonalAdd = filterSpocAddressKeys(newData, req.body.spocId);
                } else {
                    // Process data for the "Employees" modal
                    contactId = (data.length !== 0) ? data[0].employeeId + 1 + index : index + 1;
                    const member = newData["Member Type"];
                         //date of joining check date of joining should not be of future
                    if(newData["Date Of Joining"] && new Date() < newData["Date Of Joining"]) {
                        errorData.push({errorMessage: "Invalid Date of Joining", ...newData})
                        return;
                    }

                    if(newData["Date Of Joining"] && new Date(newData["Date Of Birth"]).getTime() > new Date(newData["Date Of Joining"]).getTime()) {
                            errorData.push({errorMessage: "Date of joining should be greater than date of Birth", ...newData})
                            return;
                    }


                    // client id validation and check if client is present 
                    let clientId = newData['Client'];
                    clientId = clientId.includes('-') ? clientId?.split("-")?.shift()?.slice(4): clientId?.split("EV00")?.pop()
                    const isNumber = isNaN(+clientId)
                    if(isNumber) {
                        errorData.push({errorMessage: "Invalid Client Id", ...newData})
                        return;    
                    }
                    const exists = await Client.findOne({clientId})
                    if(!exists) {
                        errorData.push({errorMessage: "Invalid Client Id", ...newData})
                        return;
                    }
                    const [clientName] = await getKeysValue(exists._id?.toString(), 'Organization', 'Clients')
                    newData['Client Name'] = clientName.value;

                    if(exists?.status === 19){
                        errorData.push({errorMessage: "Client is Inactive", ...newData})
                        return;
                    }
                    
                    if(member?.toLowerCase() == "employee" && !policyD && !newData["Location"] && typeof newData['Location'] == 'string') {
                        errorData.push({errorMessage: "Location is required", ...newData})
                        return;
                    }
                    if(member?.toLowerCase() == "employee" && !policyD && newData["Location"] && newData["Location"]?.toLowerCase() != "registered address") {
                        const locationMatched = exists.location.find((location) => location.name?.toLowerCase() == newData["Location"]?.toLowerCase())
                        if(!locationMatched) {
                            errorData.push({errorMessage: "Location doesn't matches client locations", ...newData})
                            return;
                        }
                    }
                    


                    // case 1 -> if policy number and location is present
                    //case 2 -> if policy number is present but location not present

                    if(member?.toLowerCase() == "employee" && policyD) {
                        if(!newData["Location"]){
                            errorData.push({errorMessage: "location is required", ...newData})
                            return;
                        }
                        const empLocation = policyD.organisationDetails.location.find((location) => location.name?.trim()?.toLowerCase() == newData['Location']?.trim()?.toLowerCase())
                        if(!empLocation) {
                            errorData.push({errorMessage: "location is not allowed in policy", ...newData})
                            return;
                        }
                    }
                    const [clientsSalaryBracket] = await getKeysValue(exists._id, "Salary Brackets", 'Clients')
                    const [clientsDepartments] = await getKeysValue(exists._id, "Departments", 'Clients')
                    const [clientsDesignations] = await getKeysValue(exists._id, "Designations", 'Clients')
                   
                    if(!clientsDepartments?.value && newData["Department"]) {
                        errorData.push({errorMessage: "Departments does'nt exists on client", ...newData})
                        return;
                    }
                    if(clientsDepartments?.value && newData['Department'] && !clientsDepartments?.value?.includes(newData["Department"])) {
                        errorData.push({errorMessage: "Departments does'nt exists on client", ...newData})
                        return;
                    }
                    
                    if(!clientsDesignations?.value && newData["Designation"]) {
                        errorData.push({errorMessage: "Designations does'nt exists on client", ...newData})
                        return;
                    }
                    if(clientsDesignations?.value && newData['Designation'] && !clientsDesignations?.value?.includes(newData["Designation"])) {
                        errorData.push({errorMessage: "Designations does'nt exists on client", ...newData})
                        return;
                    }

                    if(!clientsSalaryBracket?.value && employeesSalaryBracket) {
                        errorData.push({errorMessage: "Salary Bracket does'nt exists on client", ...newData})
                        return;
                    }

                    if(policyD && policyD.organisationDetails.id?.toString() != exists._id?.toString()) {
                        errorData.push({errorMessage: "Policy id and client id Mismatched", ...newData})
                        return;
                    }

                  
                    const upperCaseMember = member.toUpperCase();
                    if (upperCaseMember === "DEPENDENT") {
                     
                        // Process data for dependent employees
                        const primary = newData["Primary Employee"];
                        let firstPart = primary.slice(0, 5);
                        let employeeId = primary?.includes('-') ? primary?.split("-")?.shift()?.slice(5): primary?.split("EMP00")?.pop();

                        if (firstPart !== "EMP00" || !primary) {
                           
                            const errorMessage = "DEPENDENT data not valid for the following key(s): Primary Employee , policyId. Please provide correct values.";
                            errorData.push({
                                errorMessage: errorMessage,
                                ...newData
                            });
                            Object.keys(newData).forEach(prop => delete newData[prop]);
                            return errorData
                        } else {
                            familyDetails = getRelationshipAndPrimary(newData);
                            let Id: any = await Employee.findOne({employeeId: parseInt(employeeId) });
                            if(!Id) {
                                errorData.push({errorMessage: "Invalid Primary Employee Id", ...newData})
                                return;
                            }
                            let data = { "Member Type": upperCaseMember};
                            newData = { ...newData, ...data, attachedPrimaryEmployee: Id._id};
                            // check if primary employee is associated to client
                            if(Id.attachedClient?.toString() !== exists?._id?.toString()) {
                                const errorMessage = "Provided Primary employee is not associated to client";
                            errorData.push({
                                errorMessage: errorMessage,
                                ...newData
                            });
                            return
                            }

                            if(Id.status == 33 && (Id.employement_status == 35 || Id.employement_status == 36)) {
                                const errorMessage = "Primary Employee is Resigned or Terminated";
                                errorData.push({
                                    errorMessage: errorMessage,
                                    ...newData
                                });
                                return
                            }

                            if(policyD && policyD.productType.code == '0') {
                                errorData.push({errorMessage: "Group Term policy cannot be assigned to a depedent", ...newData})
                                return;
                            }
                            //console.log("newData.............", newData)
                           // check is policy is assigned to its primary employee
                           const isPresent = Id?.policy?.find((policy: any) => policy.policyId?.toString() == policyD?._id?.toString())
                            if(!isPresent) {
                                errorData.push({errorMessage: "This policy is not assigned to its primary employee", ...newData})
                                return;
                            }
                            if(isPresent.status == 60 || isPresent.status == 41) {
                                newData.isEndorsement = true
                                newData.policyObjectId = policyD._id
                            }

                            if(!["son", "daughter", "wife", "husband", "mother-in-law", "father-in-law", "mother in law", "father in law", "father", 'mother', 'self'].includes(newData["Relationship With Employee"]?.toLowerCase())) {
                                errorData.push({errorMessage: "relation is not allowed", ...newData})
                                return
                            }
                            const familyDetail = {
                                dob: newData["Date Of Birth"],
                                relationWithEmployee: newData["Relationship With Employee"]?.trim()?.toLowerCase()?.replaceAll(" ", "-")
                            }
                            const [dependentValidation, errorMsg] = bulkAssignmentValidationForDependent({familyDetail}, policyD, assignedPolicies)
                     
                            if(!dependentValidation) {
                                errorData.push({errorMessage: errorMsg, ...newData})
                                return;
                            }
                            assignedPolicies.push(newData['Relationship With Employee']?.toLowerCase())
                            filterPersonalAdd = filterPersonalAddressKeys(newData);
                            //if policy is of type term then it should not be assigned to dependent
                         
                        }
                        if(policyD && ![21, 23, 62].includes(policyD.status)) {
                            errorData.push({errorMessage: "cannot assign inactive policy", ...newData})
                            return;
                        }
                        if(["son", 'daughter'].includes(newData['Relationship With Employee'].toLowerCase()) && policyD?.maxChildAge){
                            const age = calculateAge(newData["Date Of Birth"])
                            const maxAge = fetchNumberFromString(policyD?.maxChildAge)
                            
                            if(+maxAge <= age) {
                                errorData.push({errorMessage: "Dependent exceeds allowed age limit", ...newData})
                                return
                            }
                        }

                    } else {
                       
                        let data = { "Member Type": upperCaseMember };
                        newData = { ...newData, ...data };
                        filterPersonalAdd = filterPersonalAddressKeys(newData);
                        familyDetails = getRelationshipAndPrimary(newData);
                        if(policyD) {
                            const policyExpiryDate = new Date(new Date(policyD.policyDetails.endDate).getTime() + (1000 * 60 * 60 * 24))
                            if(policyExpiryDate <= new Date()) {
                                errorData.push({errorMessage: "Policy is expired", ...newData})
                                return;
                            }
                            if(![21, 23, 62].includes(policyD.status)) {
                                errorData.push({erorMessage: "cannot assign inactive policy", ...newData})
                                return;
                            }
                        }
                    }
                }
                // Format the date and save the data
                const df = req.body.dateFormat;
                const newObj = await formatDate(newData, df);
                // const Client = { Client: req.body.Client };
                // const updateObj = Client ? { ...newObj, ...Client } : { ...newObj };
                if(modal == "Employee" && newObj["Member Type"]?.toLowerCase() == "employee") {
                    // check user with office email and is employee is already assigned
                    const exists = await User.findOne({username: newObj["Official Email"], employee_id: {$exists: true}})
                    if(exists) {
                        errorData.push({errorMessage: "Employee already exists with this email Id", ...newData})
                        return;
                    }
                }
                
                
                if(modal == "Employee" && newObj["Member Type"]?.toLowerCase() == "employee" && policyD) {
                    if(policyD?.planType?.gradeCriteria == "Custom" && !newData["Selected Grade"]) {
                        errorData.push({errorMessage: "Grade is Compulsory while assigning custom grade policy", ...newData})
                        return;        
                    }
                    const criteria = [
                    {
                        label: "Location",
                        value: newData["Location"],
                        valueId: policyD.organisationDetails.location?.find((location: any) =>  location.name === "Registered Address")?.id
                    },
                    {
                        label: "Date Of Birth",
                        value: newData['Date Of Birth'],
                        valueId: ""
                    },
                    {
                        label: "Department",
                        value: newData['Department'],
                        valueId: ""
                    },
                    {
                        label: "Designation",
                        value: newData['Designation'],
                        valueId: ""
                    },
                    {
                        label: "Salary Bracket",
                        value: newData['Salary Bracket'],
                        valueId: ""
                    },
                    {
                        label: "Custom",
                        value: newData["Selected Grade"],
                        valueId: ""
                    }
                    ]
                    if(policyD?.planType?.name == "FLAT" && newData["Selected Grade"]) {
                        errorData.push({errorMessage: `Grade is not allowed in policy`, ...newData})
                        return;
                    }
                   if(policyD?.planType?.gradeCriteria != "Custom" && newData["Selected Grade"]) {
                    const assignableGradeName = getEmployeeGradeName(criteria, policyD)
                    if(assignableGradeName != newData["Selected Grade"]) {
                        errorData.push({errorMessage: `Grade not found because of Missing/Incorrect ${policyD?.planType?.gradeCriteria}`, ...newData})
                        return;
                    }
                   }

             
                   const [employeeValidation, errorMsg] = bulkAssignmentValidationForEmployee({criteria}, policyD)
                  
                   if(!employeeValidation) {
                    errorData.push({errorMessage: errorMsg, ...newData})
                    return;
                   }else {
                            const employeeData = {...newObj, policyObjectId: policyD._id}
                           const saveData = await saveQuery(req, layout, employeeData, contactId, modal, filterPersonalAdd, familyDetails);
                           successData.push(newObj);
                           return newData;
                   }
               }
               const saveData = await saveQuery(req, layout, newObj, contactId, modal, filterPersonalAdd, familyDetails);
                successData.push(newObj);
                return newData;
            }
        }));
        return { successData, errorData };
    } catch (error) {
        console.log(error);
        return res.status(500).json({ errorMessage: GlobalMessage.SERVER_ERROR });
    }
};


export const saveQuery = async (
    req: MyUserRequest,
    layouts: any[],
    data: any,
    contactId: number,
    modal: string,
    address?: any,
    familyDetails?: any,
    variant?: string,
    cdBalanceData?: {[key: string]: number},
    updatedLivesCount?: any
) => {
    const userId = req.user?._id ? req.user._id : req.user.id;
    const options = {
        sort: { contactId: -1 },
    };
    let dataArray = [data];
    const baseData = data;
    let email = ""
    let clientId;
    let contactPromises = [], index = 0
    for (let layout of layouts) {
        const objectToSave = JSON.parse(JSON.stringify(layout));
        const data = dataArray[index];
        clientId = dataArray[index]?.Client
        if(clientId) {
            clientId = clientId?.includes('-') ? clientId?.split("-")?.shift()?.slice(4): clientId?.split("EV00")?.pop()
            
        }
        const newData = objectToSave.layout.map((section) => {
            const newSection = { ...section };
            newSection.children = section.children.map((subSection) => {
                const newSubSection = { ...subSection };
                newSubSection.children = subSection.children.map((row) => {
                    const newRow = { ...row };
                    newRow.children = row.children.map((column) => {
                        const newColumn = { ...column };
                        newColumn.children = column.children.map((field) => {
                            const field_lable = field.field_lable;
                            if (field_lable === "Primary Employee") {
                                if(!data.attachedPrimaryEmployee) {
                                    return null;
                                }else {
                                    return {...field, value: data.attachedPrimaryEmployee}
                                }
                                // If "Primary Employee" field is blank, skip it
                            }
                            if (field_lable === "Member Type"){
                                if(address[0].type!== "DEPENDENT") {
                                    return { ...field, value: "Employee" };

                                }else {
                                    return {...field, value: "Dependent"}
                                }
                            }
                            if (field_lable === "Location" && address[0].type!== "DEPENDENT"){
                                return { ...field, value: data["Location"] || "Registered Address" , value_id:"63aab8bae288420abc763981" };
                            }
                            if (field_lable === "Relationship With Employee" && address[0].type!== "DEPENDENT"){
                                return { ...field, value: "Self" };
                            }
                            if(field_lable === "Client") {
                                return {...field, value: `${data[field_lable]}-${data["Client Name"]}`}
                            }
                            if(field_lable == "Date Of Birth" || field_lable == "Date Of Joining") {
                                console.log('date os birth', data[field_lable])
                                return { ...field, value: data[field_lable] ? data[field_lable]?.toISOString(): "" };
                            }
                            if (data?.hasOwnProperty(field_lable)) {
                                return { ...field, value: data[field_lable] };
                            } 
                            else {
                                return field;
                            }
                        }).filter(Boolean); // Filter out null values (removed "Primary Employee" field)
                        return newColumn;
                    });
                    return newRow;
                });
                return newSubSection;
            });
            return newSection;
        });

        // console.log("OFFICIAL EMAIL ID : ", data["Official Email"]);
        // Remove empty fields in newData
        const cleanedData = newData.filter((section) => {
            return section.children.some((subSection) => {
                return subSection.children.some((row) => {
                    return row.children.some((column) => {
                        return column.children.length > 0;
                    });
                });
            });
        });
        objectToSave.layout = newData;
        objectToSave.registerSpocId = data['registerSpocId']
        objectToSave.password = "$2a$10$5464/cxidNK..nWgmJ2gfe.4/pX3XQ4EH7.30NXj5QFDQXbFgiXty"
        objectToSave.email = data["Official Email"]?.toLowerCase()
        if(address && address[0].type === "DEPENDENT"){
            objectToSave.attachedPrimaryEmployee = data.attachedPrimaryEmployee
        }
        let createdBy;
        if (req.user._id) {
            createdBy = req.user.parentsId === null ? { createdBy: req.user.companyCode } : { createdBy: req.user.parentsId };            
        } else {
            createdBy = req.user.createdBy
        }

        // console.log()
        const contactDetails = await new Promise(async (resolve, reject) => {
            const organisationId = {
                label: baseData["organisation label"],
                id: baseData['organisation Id']
            }
            let contactData;
            let data;
            let departments;
            let designations;
            let salaryBrackets;
            if (modal === "Contacts") {
                contactData = { ...objectToSave, userId, organisationId, organisationName: baseData["organisation Name"] || "", contactId, ...createdBy };
            } else if (modal === "Clients") {
                data = findDepartmentsByKeys(dataArray, createdBy);
                // console.log('consolling data .salary', JSON.stringify(data))
                departments = data.Department[0] || []
                designations = data.Designation[0] || []
                salaryBrackets = data.Salary[0] || []
                contactData = { ...objectToSave, userId, location: [], clientId: contactId, ...createdBy, settings: {enableEmployerPortal: true, enableEmployeePortal: false} };
            }
            else {
                let type = address && address[0].type;
                const client = await Clients.findOne({clientId},{_id:1})
                if (type === "DEPENDENT") { 
                    const Modal = mongoose.model(modal);
                    let data = await Modal.findOne({employeeId: parseInt(familyDetails.employeeId) });
                    let dataArray = [familyDetails.member]
                    const memberData = await checkPolicyData(req, familyDetails.policyId, data._id, dataArray)
                   
                    //console.log({ createdBy: createdBy.createdBy, employeeId: parseInt(familyDetails.employeeId), modal: modal }, "memberData....");
                    contactData = { ...objectToSave, attachedClient: client._id, type: address[0].type, preFix: "DEP00", userId, personalAddress: address[0], employeeId: contactId, memberId: memberData._id, ...createdBy, createdAt: new Date(), updatedAt: new Date(), isEndorsement: baseData?.isEndorsement, policyObjectId: baseData?.policyObjectId };
                    //console.log(contactData)
                } else {
                    const assignedPolicy: Array<{[key: string]: any}> = []
                    if(dataArray[0]?.policyObjectId) {
                        const polObj = {policyId: dataArray[0]?.policyObjectId, status: 40, enrollment_date: new Date(), customValue: dataArray[0]["Selected Grade"] || null }
                        if(variant == BulkUploadVariation.CustomDate) {
                            polObj.status = 41;
                            polObj.enrollment_date = dataArray[0]["Enrollment Date"]
                        }
                        assignedPolicy.push(polObj)
                    }
                    
                    if(variant == BulkUploadVariation.CustomDate) {
                        objectToSave.password = "$2a$10$5464/cxidNK..nWgmJ2gfe.4/pX3XQ4EH7.30NXj5QFDQXbFgiXty";
                        contactData = { ...objectToSave, policy: assignedPolicy, attachedClient: client._id, type: "EMPLOYEE", userId, personalAddress: address[0], employeeId: contactId, ...createdBy, createdAt: new Date(), updatedAt: new Date(), isEnrollment: true };
                    }else{
                        objectToSave.password = null
                        contactData = { ...objectToSave, policy: assignedPolicy, attachedClient: client._id, type: "EMPLOYEE", userId, personalAddress: address[0], employeeId: contactId, ...createdBy, createdAt: new Date(), updatedAt: new Date() };
                    }
                }
            }
            // const contactData = { ...objectToSave, userId, organisationId, contactId, ...createdBy };
            delete contactData._id; // Remove the _id property
            const Modal = mongoose.model(modal);
            const modalInstance = new Modal(contactData);    
            modalInstance.save(async (err, createdData: any) => {
                const [employeeFirstName] = await getKeysValue(
                    createdData?._id?.toString(),
                    "First Name",
                    "Employee"
                  );
                  const [employeeLastName] = await getKeysValue(
                    createdData?._id?.toString(),
                    "Last Name",
                    "Employee"
                  );
      
                if (err) return reject(err);
                if (modal === "Employee") {
                    if (createdData.type === "EMPLOYEE") {
                        await (await FamilyDetails.create({
                            employeeId: createdData._id,
                            members: [],
                            kyc: []
                        })).save();

                        if(variant == BulkUploadVariation.CustomDate) {
                            const policyDetail = await Policy.findById(createdData.policy[0]?.policyId)
                            const enrollmentDate = new Date(dataArray[0]["Enrollment Date"])
                            enrollmentDate.setUTCHours(0, 0, 0, 0);
                            policyDetail.policyDetails.startDate.setUTCHours(0, 0, 0, 0);
                            let generateId;
                            if(policyDetail.policyDetails.startDate.toISOString() != enrollmentDate.toISOString()) {
                                const clientData = await Clients.findById(createdData.attachedClient)
                                const [clientName] = await getKeysValue(createdData.attachedClient?.toString(), 'Organization', 'Clients')
                                generateId = Math.floor(100000 + Math.random() * 900000);
                                await Endorsement.create({
                                    status: 57,
                                    hr_status:75,
                                    policyId: createdData.policy[0]?.policyId,
                                    policy: policyDetail.policyCase.policyNumber,
                                    memberId: createdData._id,
                                    member: `${createdData.preFix}${createdData.employeeId}-${employeeFirstName.value} ${employeeLastName.value}`,
                                    clientId: createdData.attachedClient,
                                    client: `${clientData.preFix}${clientData.clientId}-${clientName.value}`,
                                    endorsementFor: "Member Addition",
                                    type: "COMMERCIAL",
                                    createdBy: createdData.createdBy,
                                    endorsementId: `ED-${generateId}`

                                })
                            }
                            const initialCdBalance = +policyDetail.policyDetails.cdBalance
                            const updatedCdBalance = initialCdBalance - cdBalanceData.toBeDeducted;
                            // save cd ledger entry
                            const cdLedgerBody = {
                                openBalance: +policyDetail.policyDetails.cdBalance,
                                memberId: `${createdData.preFix}-${createdData.employeeId}-${employeeFirstName.value}${employeeLastName.value}`,
                                balance: updatedCdBalance,
                                credit: 0,
                                debit: cdBalanceData.toBeDeducted,
                                memberObjectId: createdData._id,
                                memberContribution: cdBalanceData.employeeShare,
                                description: ENDORSEMENT_FOR.MEMBER_ADDITION,
                                date: new Date(),
                                endorsementId: `ED-${generateId}`
                              }
                              const updatingPolicy = await Policy.updateOne({_id: createdData.policy[0]?.policyId}, {$push: {cdLedger: cdLedgerBody}, $set: {'policyDetails.cdBalance': updatedCdBalance, ...updatedLivesCount}})
                              console.log('updateing pocliy', updatingPolicy)
                        }

                    }
                    if (createdData.type === "DEPENDENT") {
                          const policymember = {
                            enrollment_date: new Date(),
                            id:createdData.memberId,
                            status:40,
                            recordId:createdData._id
                          }

                          if(variant == BulkUploadVariation.CustomDate) {
                            policymember.status = 41;
                            policymember.enrollment_date = new Date(dataArray[0]["Enrollment Date"])
                          }

                          const clientData = await Clients.findById(createdData.attachedClient)
                          const policyData = await Policy.findById(contactData.policyObjectId)
                          const employeeDetail = await Employee.findOne({ employeeId: parseInt(familyDetails.employeeId) });
                          const [clientName] = await getKeysValue(createdData.attachedClient?.toString(), 'Organization', 'Clients')
                          const [organisationEmail] = await getKeysValue(
                            createdData.attachedClient?.toString(),
                            "Organization Email",
                            "Clients"
                          );
                          const [employeeFirstName] = await getKeysValue(
                            createdData._id?.toString(),
                            "First Name",
                            "Employee"
                          );
                          const [employeeLastName] = await getKeysValue(
                            createdData?._id?.toString(),
                            "Last Name",
                            "Employee"
                          );
                          const [employeeOfficialMail] = await getKeysValue(
                            createdData?.attachedPrimaryEmployee?.toString(),
                            "Official Email",
                            "Employee"
                          );

                          if(variant == BulkUploadVariation.CustomDate) {
                            const enrollmentDate = new Date(dataArray[0]["Enrollment Date"])
                            enrollmentDate.setUTCHours(0, 0, 0, 0);
                            policyData.policyDetails.startDate.setUTCHours(0, 0, 0, 0);
                            let genrateId = Math.floor(100000 + Math.random() * 900000);
                            if(policyData.policyDetails.startDate.toISOString() !== enrollmentDate.toISOString()) {
                                await Endorsement.create({
                                    status: 57,
                                    hr_status:75,
                                    policyId: contactData.policyObjectId,
                                    policy: policyData.policyCase.policyNumber,
                                    memberId: createdData._id,
                                    member: `${createdData.preFix}${createdData.employeeId}-${employeeFirstName.value} ${employeeLastName.value}`,
                                    clientId: createdData.attachedClient,
                                    client: `${clientData.preFix}${clientData.clientId}-${clientName.value}`,
                                    endorsementFor: "Member Addition",
                                    type: "COMMERCIAL",
                                    createdBy: createdData.createdBy,
                                    endorsementId: `ED-${genrateId}`
                                })
                            }
                            const updatedCdBalance = +policyData.policyDetails.cdBalance - cdBalanceData.toBeDeducted;
                            const cdLedgerBody = {
                                openBalance: +policyData.policyDetails.cdBalance,
                                memberId: `${createdData.preFix}-${createdData.employeeId}-${dataArray[0]["First Name"]}${dataArray[0]["Last Name"]}`,
                                balance: updatedCdBalance,
                                credit: 0,
                                debit: cdBalanceData.toBeDeducted,
                                memberObjectId: createdData._id,
                                memberContribution: cdBalanceData.employeeShare,
                                description: ENDORSEMENT_FOR.MEMBER_ADDITION,
                                date: new Date(),
                                endorsementId: policyData.policyDetails.startDate.toISOString() !== enrollmentDate.toISOString() ? `ED-${genrateId}` : "--"
                              }

                              const updatingPolicy = await Policy.updateOne({_id: contactData.policyObjectId}, {$push: {cdLedger: cdLedgerBody}, $set: {'policyDetails.cdBalance': updatedCdBalance, ...updatedLivesCount}})
                              console.log('updateing pocliy', updatingPolicy)

                          }

                          if(contactData.isEndorsement && policyData.status != 62 && variant == BulkUploadVariation.Regular) {
                            let genrateId = Math.floor(100000 + Math.random() * 900000);
                            await Endorsement.create({
                                status: 54,
                                policyId: policyData._id,
                                policy: policyData.policyCase.policyNumber,
                                memberId: createdData._id,
                                member: `${createdData.preFix}${createdData.employeeId}-${employeeFirstName.value} ${employeeLastName.value}`,
                                clientId: createdData.attachedClient,
                                client: `${clientData.preFix}${clientData.clientId}-${clientName.value}`,
                                endorsementFor: "Member Addition",
                                type: "COMMERCIAL",
                                createdBy: createdData.createdBy,
                                endorsementId: `ED-${genrateId}`

                            })
                            const endorsementDetail = {
                                endorsmentId: `ED-${genrateId}`,
                                memberId: `${createdData.preFix}${createdData.employeeId}`,
                                memberName: `${baseData["First Name"]}${baseData["Last Name"]}`,
                                policyType: policyData.productType.name,
                                policyNumber: policyData.policyCase.policyNumber,
                                requestedDate: moment(new Date()).format("MMM DD, YYYY"),
                                endorsmentValue: "Member Addition"

                            }
                            await sendEndorsmentCreateMail(true, {
                                organisationEmail: organisationEmail?.value,
                                employeeEmail: employeeOfficialMail?.value,
                                phoneNumber: req.user.phoneNumber as unknown as number,
                                supportEmail: req.user.support_email,
                                logo: req.user.logo,
                                url: req.headers.origin,
                                userName: `${employeeFirstName?.value}${employeeLastName?.value}`,
                                memberId: `${employeeDetail.preFix}${employeeDetail.employeeId}`,
                                endorsment: endorsementDetail,
                                date: moment(employeeDetail.createdAt).format("MMM DD, YYYY"),
                              });
                          }
                        
                        const allEmployeePolicyIds = employeeDetail.policy.map((policyD) => policyD.policyId?.toString())
                        const allEmployeePolicies = await Policy.find({_id: {$in: allEmployeePolicyIds}, "policyCase.policyNumber":familyDetails.policyId})
                        employeeDetail.policy.map(async (policyD, index) => {
                            const policyDetails = allEmployeePolicies.find((empPolicy) => empPolicy._id?.toString() == policyD.policyId?.toString())
                                    if(policyDetails){
                                        employeeDetail.policy[index].member.push(policymember)
                                    }
                        })
                        const upadteMemberEmpPolicy = await employeeDetail.save()
                      
                    }
                }
                if (modal === "Clients") {
                    await (await OrganisationStructure.create({ ...departments, clientId: createdData._id })).save();
                    await (await OrganisationStructure.create({ ...salaryBrackets, clientId: createdData._id })).save();
                    await (await OrganisationStructure.create({ ...designations, clientId: createdData._id })).save();
                }

                //console.log("createdData.........", createdData ,"Data is here...", objectToSave);
                if (createdData.type === "EMPLOYEE") {
                    const exists = await User.findOne({username: objectToSave.email})
                    if(exists) {
                        exists.employee_id = createdData._id;
                        exists.employee_portal = true;
                        await exists.save()
                        sendActivateMemberMail(true, {
                            organisationEmail: objectToSave.email.toLowerCase(),
                            genratePassword: "qawsed", //its static password that will be same if enrollment date is provided
                            passwordExists: true,
                            phoneNumber: req.user.phoneNumber,
                            supportEmail: (req.user as any).support_email as string,
                            logo: req.user?.logo,
                            url: req.headers.origin,
                            userName: `${employeeFirstName.value} ${employeeLastName.value}`,
                            memberId: `EMP00${createdData.employeeId}`,
                          });
                    }else {
                        if(variant == BulkUploadVariation.CustomDate) {
                            console.log("I am in the Custom Date User SAVE...", objectToSave, employeeFirstName);
                            await ( 
                                await User.create({
                                  userCode: "USER" + generateRandomNumber(),
                                  username: objectToSave.email.toLowerCase(),
                                  password: "$2a$10$5464/cxidNK..nWgmJ2gfe.4/pX3XQ4EH7.30NXj5QFDQXbFgiXty",
                                  employee_id: createdData._id,
                                  employee_portal: true,
                                  email: objectToSave.email.toLowerCase(),
                                  userType: "EMPLOYEE",
                                  roleName: null,
                                  role: null,
                                  companyCode: null
                                })
                              ).save();

                              sendActivateMemberMail(true, {
                                organisationEmail: objectToSave.email.toLowerCase(),
                                genratePassword: "qawsed", //its static password that will be same if enrollment date is provided
                                passwordExists: false,
                                phoneNumber: req.user.phoneNumber,
                                supportEmail: (req.user as any).support_email as string,
                                logo: req.user?.logo,
                                url: req.headers.origin,
                                userName: `${employeeFirstName.value} ${employeeLastName.value}`,
                                memberId: `EMP00${createdData.employeeId}`
                              });

                        }else{
                            await ( 
                                await User.create({
                                  userCode: "USER" + generateRandomNumber(),
                                  username: objectToSave.email.toLowerCase(),
                                  password: null,
                                  employee_id: createdData._id,
                                  employee_portal: true,
                                  email: objectToSave.email.toLowerCase(),
                                  userType: "EMPLOYEE",
                                  roleName: null,
                                  role: null,
                                  companyCode: null
                                })
                              ).save();
                        }
                    }

                }
                resolve(createdData);
            });
        });

        contactPromises.push(contactDetails)
        index++
    }
    try {
        const savedContacts = await Promise.all(contactPromises);
        if(modal === "Clients") {
            const enableEmployerPortal = (savedContacts[0] as any)?.settings?.enableEmployerPortal !== false;
            const options = {
            sort: { clientId: -1 },
            };
            if(enableEmployerPortal) {
                let organisationEmail = data["Organization Email"];
                let organisation = data["Organization"];
                const saltRounds = 10;
                const salt = bcrypt.genSaltSync(saltRounds);
                const genratePassword = Math.random().toString(36).slice(-8);
                const hash = bcrypt.hashSync(genratePassword, salt);
                const clientId = (savedContacts[0] as any)?.clientId;
                //console.log("(savedContacts[0] as any)?._id................",savedContacts)
                await createClientUserOrUpdate(organisationEmail, hash, (savedContacts[0] as any)?._id, enableEmployerPortal, {
                    organisationEmail,
                    genratePassword,
                    passwordExists: false,
                    phoneNumber: (req.user as any)?.phoneNumber,
                    logo: (req.user as any).logo as string,
                    url: req.headers.origin as string,
                    supportEmail: (req.user as any).support_email as string,
                    userName: organisation,
                    memberId: `EV00${clientId}`
                })
            }
        }
        if(modal == "Employee" && (savedContacts[0] as any)?.type == "EMPLOYEE" && (savedContacts[0] as any)?.policy?.length >= 1) {
            const {layout, policy, ...otherUserData} = (savedContacts[0] as any)?.toJSON()
            const token = jwt.sign(
                {
                  data: otherUserData
                },
                config.auth.jwt_secret,
                { expiresIn: config.auth.jwt_expire_in_for_enrollment }
              );

            //MAIL SHOOT until email smtp config is not provided
            if(variant == BulkUploadVariation.CustomDate){
                
            }else{
                await sendEnrolmentMail(true, {
                    memberId: `${(savedContacts[0] as any).preFix}${(savedContacts[0] as any).employeeId}`,
                    phoneNumber: req.user.phoneNumber,
                    logo: req.user?.logo,
                    url: req.headers.origin,
                    supportEmail: req.user?.support_email,
                    userName: `${dataArray[0]["First Name"]} ${dataArray[0]["Last Name"]}`,
                    isPassword: false,
                    organisationEmail: dataArray[0]['Official Email'],
                    token: token,
                  });
            }
        }

        return savedContacts;
    } catch (error) {
        console.log(error);
        return [];
    }
};