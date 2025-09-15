export const uploadExcelSkipContacts = async (req: MyUserRequest, res: express.Response, dataArray: any[], layout: any[], modal: string) => {
    try {
        let errorData = [];
        let successData = [];
        let newDatas = [];

        // Get createdBy based on user parentsId
        const createdBy = req.user.parentsId === null ? { createdBy: req.user.companyCode } : { createdBy: req.user.parentsId };

        // Parse uniqueField from request body
        const uniqueFieldString = req.body.uniqueField;
        const uniqueField = uniqueFieldString.slice(1, -1);
        const uniqueFields = JSON.parse(uniqueField);

        // Remove duplicates from dataArray based on uniqueFields
        const uniqueData = removeDuplicatesByFields(dataArray, uniqueFields);
        errorData.push(...uniqueData.removedData);

        // Parse requiredField from request body
        const requiredFieldString = req.body.requiredField;
        const requiredFieldSlice = requiredFieldString.slice(1, -1);
        const requiredField = JSON.parse(requiredFieldSlice);

        // Set keyField for Employee modal
        const keyField = 'Official Email';
       //Remove duplicates Spouse on dataArray
        const inLaws = [], totalParent = [];
        let firstEl, allowedGroup = [];
        // Employee Modal Specific Code from uploadExcelSkip function
        if (modal == "Employee" && dataArray[0]["Member Type"] == "Dependent") {
            dataArray.forEach((data) => {
                const rel = data['Relationship With Employee'].toLowerCase()

                if (['father', "mother"].includes(data['Relationship With Employee'].toLowerCase())) {
                    if (!inLaws.length && !totalParent.length && !firstEl) {
                        firstEl = rel
                    }
                    totalParent.push(rel)
                }
                if (['father in law', 'mother-in-law', "mother in law", "father-in-law"].includes(data['Relationship With Employee'].toLowerCase())) {
                    if (!inLaws.length && !totalParent.length && !firstEl) {
                        firstEl = rel
                    }
                    inLaws.push(rel)
                }
            })
            if (inLaws.length > totalParent.length) {
                allowedGroup = [...inLaws]
            } else if (inLaws.length < totalParent.length) {
                allowedGroup = [...totalParent]
            } else {
                if (firstEl?.includes('in law') || firstEl?.includes('in-law')) {
                    allowedGroup = [...inLaws]
                } else {
                    allowedGroup = [...totalParent]
                }
            }
        }

        if (modal == "Employee") {
            const newDataArray = removeDuplicateRelationInCsv(dataArray)
            dataArray = newDataArray.filteredData
            newDataArray?.removedData?.map((removeData) => {
                errorData.push({ errorMessage: `Duplicate relation or Invalid relation.`, ...removeData })
            })

            const newData = await checkChildCount(dataArray)
            dataArray = newData.filteredData
            newData?.removedData?.map((removeData) => {
                errorData.push({ errorMessage: `RelationShip ${removeData["Relationship With Employee"]} relation exceeds the limit.`, ...removeData })
            })
        }


        // Iterate through uniqueData.filteredData
        for (let newData of uniqueData.filteredData) {
            try {
                // Check if all required fields are present
                const isFieldsPresent = requiredField.every(field => newData[field]);
                if (!isFieldsPresent) {
                    const fieldName = requiredField.find(field => !newData[field]);
                    const errorMessage = `Required field is blank${fieldName ? `: ${fieldName}` : ''}. Please provide required values.`;
                    errorData.push({ errorMessage, ...newData });
                    continue;
                }

                // Validate data format
                const validData = validateData(newData, requiredField);
                const dateFormat = req.body.dateFormat;
                const formattedData = await formatDate(newData, dateFormat);

                if (validData !== true) {
                    errorData.push({ errorMessage: `Invalid data provided for the keys: ${validData}. Please provide valid values.`, ...newData });
                    continue;
                }

                // Date of Birth validation
                if (modal == "Employee" && typeof newData['Date Of Birth'] == 'string') {
                    errorData.push({ errorMessage: `Invalid data provided for the keys: Date of birth. Please provide valid values.`, ...newData })
                    continue;
                }

                // Employee validation (non-dependent)
                if (modal == 'Employee' && newData["Member Type"]?.toLowerCase() != "dependent") {
                    const isValid = validateEmployeeBulkUploadFields(newData)
                    if (isValid !== true) {
                        errorData.push({ errorMessage: `Invalid data provided for the keys: ${isValid}. Please provide valid values.`, ...newData });
                        continue;
                    }
                }

                // Dependent validation
                if (modal == "Employee" && newData["Member Type"]?.toLowerCase() == "dependent") {
                    const isValid = validateDependentBulkUploadFields(newData)
                    if (isValid !== true) {
                        errorData.push({ errorMessage: `Invalid data provided for the keys: ${isValid}. Please provide valid values.`, ...newData });
                        continue;
                    }
    
                    // Check if primary employee exists
                    const empId = newData["Primary Employee"]?.slice(5)
                    const employee = await Employee.findOne({ employeeId: parseInt(empId) })
                    if (!employee) {
                        errorData.push({ errorMessage: `Primary employee doesn't Exists`, ...newData });
                        continue;
                    }

                    const FamilyMember = await FamilyDetails.findOne({ employeeId: employee._id })

                    // Non-child relationship validations
                    if (newData["Relationship With Employee"]?.toLowerCase() !== "son" && newData["Relationship With Employee"]?.toLowerCase() !== "daughter") {
                        const policyD = await Policy.findOne({ 'policyCase.policyNumber': newData?.policyId })
                        const empPolicy = employee.policy.find((emp) => emp.policyId?.toString() == policyD?._id?.toString());
                        if (!empPolicy) {
                            errorData.push({ errorMessage: "Policy is not assigned to its Primary employee", ...newData })
                            continue;
                        }

                        const empDeps = empPolicy.member.map((member) => member?.id?.toString())
                        const alreadyExistsRelations = FamilyMember.members.filter((member) => empDeps.includes(member?._id?.toString()))

                        let exists = false
                        const existingRelations = alreadyExistsRelations.map((member) => member?.relationWithEmployee?.toLowerCase())

                        if (existingRelations) {
                            if (existingRelations.includes(newData["Relationship With Employee"]?.toLowerCase())) {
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

                        if (exists) {
                            errorData.push({ errorMessage: `RelationShip ${newData["Relationship With Employee"]} is Already Exists.`, ...newData })
                            continue;
                        }

                        // Single parent policy validation
                        if (policyD?.planType?.setOfParents == 'single' && ["father-in-law", "mother-in-law", "father in law", "mother in law", "father", "mother"].includes(newData["Relationship With Employee"]?.toLowerCase())) {
                            const currentRelation = newData["Relationship With Employee"]?.toLowerCase()
                            if ((["father-in-law", "mother-in-law", "father in law", "mother in law"].includes(currentRelation) && (existingRelations.includes('father') && existingRelations.includes('mother'))) || !allowedGroup.includes(currentRelation)) {
                                errorData.push({ errorMessage: `Relationship ${newData['Relationship With Employee']} is not allowed` })
                                continue;
                            }
                            if ((["father", "mother"].includes(currentRelation) && (existingRelations.includes('father-in-law') && existingRelations.includes('mother-in-law') && existingRelations.includes('father in law') && existingRelations.includes('mother in law'))) || !allowedGroup.includes(currentRelation)) {
                                errorData.push({ errorMessage: `Relationship ${newData['Relationship With Employee']} is not allowed` })
                                continue;
                            }
                        }
                    }

                    // Child relationship validations
                    if ((newData["Relationship With Employee"]?.toLowerCase() == "son" || newData["Relationship With Employee"]?.toLowerCase() == "daughter")) {
                        const policyD = await Policy.findOne({ 'policyCase.policyNumber': newData?.policyId })
                        const basicConfig = policyD?.planType.basicConfig
                        const isChildAllowed = basicConfig?.split("1C").length - 1

                        if (FamilyMember) {
                            const childArray = FamilyMember.members?.filter((item) => item.relationWithEmployee?.toLowerCase() === "son" || item.relationWithEmployee?.toLowerCase() === "daughter");
                            if (isChildAllowed <= childArray?.length) {
                                errorData.push({ errorMessage: `RelationShip ${newData["Relationship With Employee"]} relation exceeds the limit.`, ...newData })
                                continue;
                            }
                        }

                        // Track children per employee to prevent exceeding limits
                        if (emps[newData["Primary Employee"]]) {
                            const existingEmployees = emps[newData["Primary Employee"]]
                            const everythingSame = existingEmployees.find((emp) => emp["First Name"] == newData["First Name"] && emp["Last Name"] == newData["Last Name"] && emp["Relationship With Employee"] == newData["Relationship With Employee"])
                            if (everythingSame) {
                                errorData.push({ errorMessage: `Relationship ${newData["Relationship With Employee"]} relation exceeds the limit.`, ...newData })
                                continue;
                            }
                            emps[newData["Primary Employee"]] = [...emps[newData["Primary Employee"]], { ...newData }]
                        } else {
                            emps[newData["Primary Employee"]] = [{ ...newData }];
                        }
                    }
                }

                // Check if data already exists in database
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
            return helper.generateSucc(res, GlobalMessage.DATA_SAVED, {
                successData: successData.length,
                skipCount: errorData.length,
                overWriteCount: 0,
                overWriteData: [],
                errorData
            });
        } else {
            // Return error message if no data is saved
            return helper.generateErr(res, "Data Not Saved!");
        }

    } catch (error) {
        console.log(error);
        return res.status(500).json({ message: GlobalMessage.SERVER_ERROR });
    }
};

export const dataSkipNew = async (req: MyUserRequest, res: express.Response, dataArray: any[], layout: any[], modal: string) => {
    try {
        let errorData = [];
        let successData = [];
        // Determine who created the request
        const createdBy = req.user.parentsId === null ? { createdBy: req.user.companyCode } : { createdBy: req.user.parentsId };
        // Parse unique field from request body
        const uniqueFieldString = req.body.uniqueField;
        const uniqueField = JSON.parse(uniqueFieldString.slice(1, -1));
        // Process each data item in dataArray

        const assignedPolicies = []
        const matchedDataArray = await Promise.all(dataArray.map(async (newData: any, index) => {
            const policyD = await Policy.findOne({ 'policyCase.policyNumber': newData?.policyId })

            if (newData?.policyId && !policyD) {
                errorData.push({ errorMessage: "Invalid policy Number", ...newData })
                return
            }
            // Get keys and values from the new data
            const keys = Object.keys(newData);
            const values = Object.values(newData);
            // Find matching fields in the new data

            const countryRegex = new RegExp(`\\b${newData.Country || newData.country}\\b`, 'i');
            const stateRegex = new RegExp(`\\b${newData.State || newData.state}\\b`, 'i');
            const cityRegex = new RegExp(`\\b${newData.City || newData.city}\\b`, 'i');
            const countryExists = await Countries.findOne({ name: { $regex: countryRegex } })

            let employeesSalaryBracket;
            if (modal == "Employee" && !!newData["Salary Bracket"] && !!newData["Salary"]) {
                const [min, max] = newData["Salary Bracket"].split("-")
                const salary = +newData["Salary"]
                if (+min > salary || +max < salary) {
                    errorData.push({ errorMessage: "Salary Bracket and Salary Mismatched", ...newData })
                    return;
                }
            }
            if (modal == "Employee" && !!newData["Salary Bracket"]) {
                employeesSalaryBracket = newData["Salary Bracket"]
                const { localInformation: { currency, countryCurrencyCode } } = (req.user as any)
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
                if (maxSalary == "Above" || maxSalary == "above" || maxSalary == "ABOVE") {
                    newData["Salary Bracket"] = `${finalMin} - Above`
                } else {
                    newData["Salary Bracket"] = `${finalMin} - ${finalMax}`
                }

            }

            if (!countryExists && (newData["Country"] || newData["country"])) {
                const errorMessage = "Country does not exists"
                errorData.push({ errorMessage: errorMessage, ...newData })
                return;
            }


            // checking if state exists
            const stateExists = await States.findOne({ country_name: { $regex: countryRegex }, name: { $regex: stateRegex } })

            if (!stateExists && (newData["State"] || newData["state"])) {
                const errorMessage = "State does not exists"
                errorData.push({ errorMessage: errorMessage, ...newData })
                return;
            }
            // checking if city exists
            const cityExists = await Cities.findOne({ country_name: { $regex: countryRegex }, state_name: { $regex: stateRegex }, name: { $regex: cityRegex } })

            if (!cityExists && (newData["City"] || newData["city"])) {
                const errorMessage = "city does not exists"
                errorData.push({ errorMessage: errorMessage, ...newData })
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
                if (modal === "Employee") {
                    // Process data for the "Employees" modal
                    contactId = (data.length !== 0) ? data[0].employeeId + 1 + index : index + 1;
                    const member = newData["Member Type"];
                    //date of joining check date of joining should not be of future
                    if (newData["Date Of Joining"] && new Date() < newData["Date Of Joining"]) {
                        errorData.push({ errorMessage: "Invalid Date of Joining", ...newData })
                        return;
                    }

                    if (newData["Date Of Joining"] && new Date(newData["Date Of Birth"]).getTime() > new Date(newData["Date Of Joining"]).getTime()) {
                        errorData.push({ errorMessage: "Date of joining should be greater than date of Birth", ...newData })
                        return;
                    }


                    // client id validation and check if client is present 
                    let clientId = newData['Client'];
                    clientId = clientId.includes('-') ? clientId?.split("-")?.shift()?.slice(4) : clientId?.split("EV00")?.pop()
                    const isNumber = isNaN(+clientId)
                    if (isNumber) {
                        errorData.push({ errorMessage: "Invalid Client Id", ...newData })
                        return;
                    }
                    const exists = await Client.findOne({ clientId })
                    if (!exists) {
                        errorData.push({ errorMessage: "Invalid Client Id", ...newData })
                        return;
                    }
                    const [clientName] = await getKeysValue(exists._id?.toString(), 'Organization', 'Clients')
                    newData['Client Name'] = clientName.value;

                    if (exists?.status === 19) {
                        errorData.push({ errorMessage: "Client is Inactive", ...newData })
                        return;
                    }

                    if (member?.toLowerCase() == "employee" && !policyD && !newData["Location"] && typeof newData['Location'] == 'string') {
                        errorData.push({ errorMessage: "Location is required", ...newData })
                        return;
                    }
                    if (member?.toLowerCase() == "employee" && !policyD && newData["Location"] && newData["Location"]?.toLowerCase() != "registered address") {
                        const locationMatched = exists.location.find((location) => location.name?.toLowerCase() == newData["Location"]?.toLowerCase())
                        if (!locationMatched) {
                            errorData.push({ errorMessage: "Location doesn't matches client locations", ...newData })
                            return;
                        }
                    }



                    // case 1 -> if policy number and location is present
                    //case 2 -> if policy number is present but location not present

                    if (member?.toLowerCase() == "employee" && policyD) {
                        if (!newData["Location"]) {
                            errorData.push({ errorMessage: "location is required", ...newData })
                            return;
                        }
                        const empLocation = policyD.organisationDetails.location.find((location) => location.name?.trim()?.toLowerCase() == newData['Location']?.trim()?.toLowerCase())
                        if (!empLocation) {
                            errorData.push({ errorMessage: "location is not allowed in policy", ...newData })
                            return;
                        }
                    }
                    const [clientsSalaryBracket] = await getKeysValue(exists._id, "Salary Brackets", 'Clients')
                    const [clientsDepartments] = await getKeysValue(exists._id, "Departments", 'Clients')
                    const [clientsDesignations] = await getKeysValue(exists._id, "Designations", 'Clients')

                    if (!clientsDepartments?.value && newData["Department"]) {
                        errorData.push({ errorMessage: "Departments does'nt exists on client", ...newData })
                        return;
                    }
                    if (clientsDepartments?.value && newData['Department'] && !clientsDepartments?.value?.includes(newData["Department"])) {
                        errorData.push({ errorMessage: "Departments does'nt exists on client", ...newData })
                        return;
                    }

                    if (!clientsDesignations?.value && newData["Designation"]) {
                        errorData.push({ errorMessage: "Designations does'nt exists on client", ...newData })
                        return;
                    }
                    if (clientsDesignations?.value && newData['Designation'] && !clientsDesignations?.value?.includes(newData["Designation"])) {
                        errorData.push({ errorMessage: "Designations does'nt exists on client", ...newData })
                        return;
                    }

                    if (!clientsSalaryBracket?.value && employeesSalaryBracket) {
                        errorData.push({ errorMessage: "Salary Bracket does'nt exists on client", ...newData })
                        return;
                    }

                    if (policyD && policyD.organisationDetails.id?.toString() != exists._id?.toString()) {
                        errorData.push({ errorMessage: "Policy id and client id Mismatched", ...newData })
                        return;
                    }


                    const upperCaseMember = member.toUpperCase();
                    if (upperCaseMember === "DEPENDENT") {
                        // Process data for dependent employees
                        const primary = newData["Primary Employee"];
                        let firstPart = primary.slice(0, 5);
                        let employeeId = primary?.includes('-') ? primary?.split("-")?.shift()?.slice(5) : primary?.split("EMP00")?.pop();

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
                            let Id: any = await Employee.findOne({ employeeId: parseInt(employeeId) });
                            if (!Id) {
                                errorData.push({ errorMessage: "Invalid Primary Employee Id", ...newData })
                                return;
                            }
                            let data = { "Member Type": upperCaseMember };
                            newData = { ...newData, ...data, attachedPrimaryEmployee: Id._id };
                            // check if primary employee is associated to client
                            if (Id.attachedClient?.toString() !== exists?._id?.toString()) {
                                const errorMessage = "Provided Primary employee is not associated to client";
                                errorData.push({
                                    errorMessage: errorMessage,
                                    ...newData
                                });
                                return
                            }

                            if (Id.status == 33 && (Id.employement_status == 35 || Id.employement_status == 36)) {
                                const errorMessage = "Primary Employee is Resigned or Terminated";
                                errorData.push({
                                    errorMessage: errorMessage,
                                    ...newData
                                });
                                return
                            }

                            if (policyD && policyD.productType.code == '0') {
                                errorData.push({ errorMessage: "Group Term policy cannot be assigned to a depedent", ...newData })
                                return;
                            }
                            //console.log("newData.............", newData)
                            // check is policy is assigned to its primary employee
                            const isPresent = Id?.policy?.find((policy: any) => policy.policyId?.toString() == policyD?._id?.toString())
                            if (!isPresent) {
                                errorData.push({ errorMessage: "This policy is not assigned to its primary employee", ...newData })
                                return;
                            }
                            if (isPresent.status == 60 || isPresent.status == 41) {
                                newData.isEndorsement = true
                                newData.policyObjectId = policyD._id
                            }

                            if (!["son", "daughter", "wife", "husband", "mother-in-law", "father-in-law", "mother in law", "father in law", "father", 'mother', 'self'].includes(newData["Relationship With Employee"]?.toLowerCase())) {
                                errorData.push({ errorMessage: "relation is not allowed", ...newData })
                                return
                            }
                            const familyDetail = {
                                dob: newData["Date Of Birth"],
                                relationWithEmployee: newData["Relationship With Employee"]?.trim()?.toLowerCase()?.replaceAll(" ", "-")
                            }
                            const [dependentValidation, errorMsg] = bulkAssignmentValidationForDependent({ familyDetail }, policyD, assignedPolicies)

                            if (!dependentValidation) {
                                errorData.push({ errorMessage: errorMsg, ...newData })
                                return;
                            }
                            assignedPolicies.push(newData['Relationship With Employee']?.toLowerCase())
                            filterPersonalAdd = filterPersonalAddressKeys(newData);
                            //if policy is of type term then it should not be assigned to dependent

                        }
                        if (policyD && ![21, 23, 62].includes(policyD.status)) {
                            errorData.push({ errorMessage: "cannot assign inactive policy", ...newData })
                            return;
                        }
                        if (["son", 'daughter'].includes(newData['Relationship With Employee'].toLowerCase()) && policyD?.maxChildAge) {
                            const age = calculateAge(newData["Date Of Birth"])
                            const maxAge = fetchNumberFromString(policyD?.maxChildAge)

                            if (+maxAge <= age) {
                                errorData.push({ errorMessage: "Dependent exceeds allowed age limit", ...newData })
                                return
                            }
                        }

                    } else {

                        let data = { "Member Type": upperCaseMember };
                        newData = { ...newData, ...data };
                        filterPersonalAdd = filterPersonalAddressKeys(newData);
                        familyDetails = getRelationshipAndPrimary(newData);
                        if (policyD) {
                            const policyExpiryDate = new Date(new Date(policyD.policyDetails.endDate).getTime() + (1000 * 60 * 60 * 24))
                            if (policyExpiryDate <= new Date()) {
                                errorData.push({ errorMessage: "Policy is expired", ...newData })
                                return;
                            }
                            if (![21, 23, 62].includes(policyD.status)) {
                                errorData.push({ erorMessage: "cannot assign inactive policy", ...newData })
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
                if (modal == "Employee" && newObj["Member Type"]?.toLowerCase() == "employee") {
                    // check user with office email and is employee is already assigned
                    const exists = await User.findOne({ username: newObj["Official Email"], employee_id: { $exists: true } })
                    if (exists) {
                        errorData.push({ errorMessage: "Employee already exists with this email Id", ...newData })
                        return;
                    }
                }


                if (modal == "Employee" && newObj["Member Type"]?.toLowerCase() == "employee" && policyD) {
                    if (policyD?.planType?.gradeCriteria == "Custom" && !newData["Selected Grade"]) {
                        errorData.push({ errorMessage: "Grade is Compulsory while assigning custom grade policy", ...newData })
                        return;
                    }
                    const criteria = [
                        {
                            label: "Location",
                            value: newData["Location"],
                            valueId: policyD.organisationDetails.location?.find((location: any) => location.name === "Registered Address")?.id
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
                    if (policyD?.planType?.name == "FLAT" && newData["Selected Grade"]) {
                        errorData.push({ errorMessage: `Grade is not allowed in policy`, ...newData })
                        return;
                    }
                    if (policyD?.planType?.gradeCriteria != "Custom" && newData["Selected Grade"]) {
                        const assignableGradeName = getEmployeeGradeName(criteria, policyD)
                        if (assignableGradeName != newData["Selected Grade"]) {
                            errorData.push({ errorMessage: `Grade not found because of Missing/Incorrect ${policyD?.planType?.gradeCriteria}`, ...newData })
                            return;
                        }
                    }


                    const [employeeValidation, errorMsg] = bulkAssignmentValidationForEmployee({ criteria }, policyD)

                    if (!employeeValidation) {
                        errorData.push({ errorMessage: errorMsg, ...newData })
                        return;
                    } else {
                        const employeeData = { ...newObj, policyObjectId: policyD._id }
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

export const getSkipValue = async (
    req: MyUserRequest,
    modal: string,
    field: any,
    values: any
) => {
    try {
        let valuesData;
        // Check the modal type and field type to determine how to handle values
        if (modal === "Contacts" && (field.field === "Mobile" || field.field === "Office Phone Number")) {
            valuesData = values.values.toString();
        } else if (modal === "Clients" && field.field === "Organization Phone Number") {
            valuesData = values.values.toString();
        } else if (field.field === "Contact Number" || field.field === "Office Contact Number") {
            valuesData = values.values.toString();
        } else {
            valuesData = values.values;
        }
        // Determine the createdBy based on user's parentsId
        const createdBy = req.user.parentsId === null ? { createdBy: req.user.companyCode } : { createdBy: req.user.parentsId };
        // Define the criteria for aggregation
        let criteria = [
            {
                $match: {
                    createdBy: createdBy.createdBy,
                },
            },
            {
                $unwind: {
                    path: "$layout"
                }
            },
            {
                $unwind: {
                    path: "$layout.children"
                }
            },
            {
                $unwind: {
                    path: "$layout.children.children"
                }
            },
            {
                $unwind: {
                    path: "$layout.children.children.children",
                }
            },
            {
                $unwind: {
                    path: "$layout.children.children.children.children",
                }
            },
            {
                $project: {
                    field: "$layout.children.children.children.children.field_lable",
                    value: "$layout.children.children.children.children.value",
                    unique: "$layout.children.children.children.children.unique",
                }
            },
            {
                $match: {
                    field: field.field,
                    value: valuesData
                }
            },
            {
                $project: {
                    field: 1,
                    value: 1,
                    unique: 1
                }
            }
        ];
        // Execute the aggregation
        const Modal = mongoose.model(modal);
        let data = await Modal.aggregate(criteria);
        return data;
    } catch (error) {
        console.error(error);
        return error;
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
    cdBalanceData?: { [key: string]: number },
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
        if (clientId) {
            clientId = clientId?.includes('-') ? clientId?.split("-")?.shift()?.slice(4) : clientId?.split("EV00")?.pop()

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
                                if (!data.attachedPrimaryEmployee) {
                                    return null;
                                } else {
                                    return { ...field, value: data.attachedPrimaryEmployee }
                                }
                                // If "Primary Employee" field is blank, skip it
                            }
                            if (field_lable === "Member Type") {
                                if (address[0].type !== "DEPENDENT") {
                                    return { ...field, value: "Employee" };

                                } else {
                                    return { ...field, value: "Dependent" }
                                }
                            }
                            if (field_lable === "Location" && address[0].type !== "DEPENDENT") {
                                return { ...field, value: data["Location"] || "Registered Address", value_id: "63aab8bae288420abc763981" };
                            }
                            if (field_lable === "Relationship With Employee" && address[0].type !== "DEPENDENT") {
                                return { ...field, value: "Self" };
                            }
                            if (field_lable === "Client") {
                                return { ...field, value: `${data[field_lable]}-${data["Client Name"]}` }
                            }
                            if (field_lable == "Date Of Birth" || field_lable == "Date Of Joining") {
                                console.log('date os birth', data[field_lable])
                                return { ...field, value: data[field_lable] ? data[field_lable]?.toISOString() : "" };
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
        if (address && address[0].type === "DEPENDENT") {
            objectToSave.attachedPrimaryEmployee = data.attachedPrimaryEmployee
        }
        let createdBy;
        if (req.user._id) {
            createdBy = req.user.parentsId === null ? { createdBy: req.user.companyCode } : { createdBy: req.user.parentsId };
        } else {
            createdBy = req.user.createdBy
        }
        // Contact Details Processing Section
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
                contactData = {
                    ...objectToSave,
                    userId,
                    organisationId,
                    organisationName: baseData["organisation Name"] || "",
                    contactId,
                    ...createdBy
                };
            } else if (modal === "Clients") {
                data = findDepartmentsByKeys(dataArray, createdBy);
                departments = data.Department[0] || []
                designations = data.Designation[0] || []
                salaryBrackets = data.Salary[0] || []
                contactData = {
                    ...objectToSave,
                    userId,
                    location: [],
                    clientId: contactId,
                    ...createdBy,
                    settings: {
                        enableEmployerPortal: true,
                        enableEmployeePortal: false
                    }
                };
            }
            else {
                let type = address && address[0].type;
                const client = await Clients.findOne({ clientId }, { _id: 1 })

                if (type === "DEPENDENT") {
                    const Modal = mongoose.model(modal);
                    let data = await Modal.findOne({ employeeId: parseInt(familyDetails.employeeId) });
                    let dataArray = [familyDetails.member]
                    const memberData = await checkPolicyData(req, familyDetails.policyId, data._id, dataArray)

                    contactData = {
                        ...objectToSave,
                        attachedClient: client._id,
                        type: address[0].type,
                        preFix: "DEP00",
                        userId,
                        personalAddress: address[0],
                        employeeId: contactId,
                        memberId: memberData._id,
                        ...createdBy,
                        createdAt: new Date(),
                        updatedAt: new Date(),
                        isEndorsement: baseData?.isEndorsement,
                        policyObjectId: baseData?.policyObjectId
                    };
                } else {
                    const assignedPolicy: Array<{ [key: string]: any }> = []
                    if (dataArray[0]?.policyObjectId) {
                        const polObj = {
                            policyId: dataArray[0]?.policyObjectId,
                            status: 40,
                            enrollment_date: new Date(),
                            customValue: dataArray[0]["Selected Grade"] || null
                        }
                        if (variant == BulkUploadVariation.CustomDate) {
                            polObj.status = 41;
                            polObj.enrollment_date = dataArray[0]["Enrollment Date"]
                        }
                        assignedPolicy.push(polObj)
                    }

                    if (variant == BulkUploadVariation.CustomDate) {
                        objectToSave.password = "$2a$10$5464/cxidNK..nWgmJ2gfe.4/pX3XQ4EH7.30NXj5QFDQXbFgiXty";
                        contactData = {
                            ...objectToSave,
                            policy: assignedPolicy,
                            attachedClient: client._id,
                            type: "EMPLOYEE",
                            userId,
                            personalAddress: address[0],
                            employeeId: contactId,
                            ...createdBy,
                            createdAt: new Date(),
                            updatedAt: new Date(),
                            isEnrollment: true
                        };
                    } else {
                        objectToSave.password = null
                        contactData = {
                            ...objectToSave,
                            policy: assignedPolicy,
                            attachedClient: client._id,
                            type: "EMPLOYEE",
                            userId,
                            personalAddress: address[0],
                            employeeId: contactId,
                            ...createdBy,
                            createdAt: new Date(),
                            updatedAt: new Date()
                        };
                    }
                }
            }

            // Remove the _id property and save contact
            delete contactData._id;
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

                // Additional processing based on modal type...
                // [Rest of the save callback logic would continue here]

                resolve(createdData);
            });
        });

        contactPromises.push(contactDetails)
        index++
    }
    try {
        const savedContacts = await Promise.all(contactPromises);
        if (modal === "Clients") {
            const enableEmployerPortal = (savedContacts[0] as any)?.settings?.enableEmployerPortal !== false;
            const options = {
                sort: { clientId: -1 },
            };
            if (enableEmployerPortal) {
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
        if (modal == "Employee" && (savedContacts[0] as any)?.type == "EMPLOYEE" && (savedContacts[0] as any)?.policy?.length >= 1) {
            const { layout, policy, ...otherUserData } = (savedContacts[0] as any)?.toJSON()
            const token = jwt.sign(
                {
                    data: otherUserData
                },
                config.auth.jwt_secret,
                { expiresIn: config.auth.jwt_expire_in_for_enrollment }
            );

            //MAIL SHOOT until email smtp config is not provided
            if (variant == BulkUploadVariation.CustomDate) {

            } else {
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