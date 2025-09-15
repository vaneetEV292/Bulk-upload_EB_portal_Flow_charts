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

        // Set keyField for Contacts
        const keyField = 'Organization Email';

        // Iterate through uniqueData.filteredData
        for (let newData of uniqueData.filteredData) {
            try {
                // Process organization Id for Contacts
                const orgId = newData["organisation Id"] ? newData["organisation Id"] : "";
                const id = orgId ? orgId.split("EV00") : "";
                
               newData["Location Name"] = "Registered Address"
               newData["Location Type"] = "Registered Address"
 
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

                // Validate Contact specific fields
                //"Ownership", "State", "City", "Country","Industry", "Sub-Industry","Organization Phone Number"
                //"Organization Email","Building/Street Name","Pincode","Website URL","Chief Contact Name", "Chief Contact Designation"
                //"Location Name", "Location Type","Select SPOC"
                 const isValid = validateClientBulkUploadFields(newData)
                    if(isValid !== true) {
                        errorData.push({ errorMessage: `Invalid data provided for the keys: ${isValid}. Please provide valid values.`, ...newData });
                        continue;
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

export const dataSkipNewContacts = async (req: MyUserRequest, res: express.Response, dataArray: any[], layout: any[], modal: string) => {
    try {
        let errorData = [];
        let successData = [];
        
        // Determine who created the request
        const createdBy = req.user.parentsId === null ? { createdBy: req.user.companyCode } : { createdBy: req.user.parentsId };
        
        // Parse unique field from request body
        const uniqueFieldString = req.body.uniqueField;
        const uniqueField = JSON.parse(uniqueFieldString.slice(1, -1));
        
        // Process each data item in dataArray
        const matchedDataArray = await Promise.all(dataArray.map(async (newData: any, index) => {
            // Get keys and values from the new data
            const keys = Object.keys(newData);
            const values = Object.values(newData);
            
            // Geographic validation
            const countryRegex = new RegExp(`\\b${newData.Country || newData.country}\\b`, 'i');
            const stateRegex = new RegExp(`\\b${newData.State || newData.state}\\b`, 'i');
            const cityRegex = new RegExp(`\\b${newData.City || newData.city}\\b`, 'i');
            const countryExists = await Countries.findOne({name: {$regex: countryRegex}})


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


            // Validate country exists
            if(!countryExists && (newData["Country"] || newData["country"])) {
                const errorMessage = "Country does not exists"
                errorData.push({errorMessage: errorMessage, ...newData})
                return;
            }

            // Validate state exists
            const stateExists = await States.findOne({country_name: {$regex: countryRegex}, name: {$regex: stateRegex}})
            if(!stateExists && (newData["State"] || newData["state"])) {
                const errorMessage = "State does not exists"
                errorData.push({errorMessage: errorMessage, ...newData})
                return;
            }
            
            // Validate city exists
            const cityExists = await Cities.findOne({country_name: {$regex: countryRegex}, state_name: {$regex: stateRegex}, name: {$regex: cityRegex}})
            if(!cityExists && (newData["City"] || newData["city"])) {
                const errorMessage = "city does not exists"
                errorData.push({errorMessage: errorMessage, ...newData})
                return;
            }

            // Find matching fields based on unique field criteria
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
            if (skipData.length === 0) {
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
                // Process new contact data
                const data: any = await getContactId(req, modal);
                let contactId;
                
                // Generate contact ID
                contactId = (data.length !== 0) ? data[0].contactId + 1 + index : index + 1;

                // Format the date and save the data
                const df = req.body.dateFormat;
                const newObj = await formatDate(newData, df);

                // Save the contact data
                const saveData = await saveQuery(req, layout, newObj, contactId, modal, null, null);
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
                const client = await Clients.findOne({clientId},{_id:1})
                
                if (type === "DEPENDENT") { 
                    const Modal = mongoose.model(modal);
                    let data = await Modal.findOne({employeeId: parseInt(familyDetails.employeeId) });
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
                    const assignedPolicy: Array<{[key: string]: any}> = []
                    if(dataArray[0]?.policyObjectId) {
                        const polObj = {
                            policyId: dataArray[0]?.policyObjectId, 
                            status: 40, 
                            enrollment_date: new Date(), 
                            customValue: dataArray[0]["Selected Grade"] || null 
                        }
                        if(variant == BulkUploadVariation.CustomDate) {
                            polObj.status = 41;
                            polObj.enrollment_date = dataArray[0]["Enrollment Date"]
                        }
                        assignedPolicy.push(polObj)
                    }
                    
                    if(variant == BulkUploadVariation.CustomDate) {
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